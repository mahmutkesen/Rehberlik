import asyncio
import base64
import gc
import hashlib
import hmac
import io
import json
import os
import re
import time
from typing import Any, Optional

import httpx
import pdfplumber

try:  # PyMuPDF: düşük RAM'li metin okuma ve sayfa görseli üretimi
    import pymupdf as fitz  # type: ignore
except Exception:  # noqa: BLE001
    try:
        import fitz  # type: ignore
    except Exception:  # noqa: BLE001
        fitz = None  # type: ignore
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()

app = FastAPI(
    title="Dershane PDF Deneme Analiz Servisi",
    description="Hibrit (pdfplumber + Gemini Flash Vision) PDF deneme ayrıştırıcı ve matematiksel sağlama servisi",
    version="1.2.0",
)

_allowed_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
_extra_origin = os.getenv("FRONTEND_ORIGIN", "").strip()
if _extra_origin:
    for _o in _extra_origin.split(","):
        if _o.strip():
            _allowed_origins.append(_o.strip())

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_origin_regex=r"^https://[a-z0-9-]+\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Secret", "X-Parser-Token"],
)


def verify_backend_secret(
    x_api_secret: Optional[str] = Header(default=None),
    x_parser_token: Optional[str] = Header(default=None),
):
    """Yalnızca Next.js sunucusunun veya kısa ömürlü imzalı admin token'ının erişmesine izin verir."""
    expected = os.getenv("BACKEND_API_SECRET", "").strip()
    if not expected:
        return
    if x_api_secret and hmac.compare_digest(x_api_secret, expected):
        return
    if x_parser_token and "." in x_parser_token:
        exp_str, sig = x_parser_token.split(".", 1)
        try:
            exp_ms = int(exp_str)
        except ValueError:
            exp_ms = 0
        if exp_ms > int(time.time() * 1000):
            expected_sig = hmac.new(
                expected.encode("utf-8"),
                f"upload.{exp_str}".encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()
            if hmac.compare_digest(sig, expected_sig):
                return
    raise HTTPException(status_code=401, detail="Yetkisiz backend isteği.")


# ----------------------------------------------------------------------------
# Modeller
# ----------------------------------------------------------------------------
class TopicResultInput(BaseModel):
    rawTopicName: str
    subjectName: str
    correct: int = 0
    wrong: int = 0
    empty: int = 0


class SubjectScoreInput(BaseModel):
    subjectName: str
    correct: int = 0
    wrong: int = 0
    empty: int = 0
    net: Optional[float] = None
    expectedQuestionCount: Optional[int] = None


class ParsedStudentRow(BaseModel):
    rowIndex: int
    studentNo: str = ""
    rawFullName: str
    rawClassName: str = ""
    attended: bool = True
    totalNet: float = 0.0
    subjectScores: list[SubjectScoreInput] = []
    topicDetails: list[TopicResultInput] = []
    mathWarnings: list[str] = []
    hasMathError: bool = False


class ParsePdfResponse(BaseModel):
    examTitle: str
    curriculumType: str
    extractionMethod: str
    pageCount: int
    students: list[ParsedStudentRow]
    rawTextPreview: str = ""
    parserNote: str = ""


# ----------------------------------------------------------------------------
# Yardımcılar
# ----------------------------------------------------------------------------
_I_TABLE = {ord("İ"): "i", ord("I"): "i", ord("ı"): "i"}


def fold(text: str) -> str:
    """Türkçe i/İ/I/ı farklarını yok sayarak küçük harfe çevirir."""
    return text.translate(_I_TABLE).lower()


def to_float(value: str) -> float:
    return float(value.replace(",", "."))


def calculate_net(correct: int, wrong: int, divisor: int) -> float:
    if divisor <= 0:
        return float(correct)
    return round(correct - (wrong / divisor), 2)


def normalize_subject_name(raw: str) -> str:
    low = fold(raw)
    if "turkce" in low.replace("ü", "u").replace("ç", "c") or low.strip() == "tur":
        return "Türkçe"
    if "sosyal" in low or low.strip() == "sos":
        return "Sosyal Bilgiler"
    if "inkilap" in low:
        return "T.C. İnkılap Tarihi"
    if low.startswith("din") or " din " in f" {low} ":
        return "Din Kültürü"
    if "ingilizce" in low or low.strip() == "ing":
        return "İngilizce"
    if "matematik" in low or low.strip() == "mat":
        return "Matematik"
    if low.strip().startswith("fen"):
        return "Fen Bilimleri"
    return raw.strip()


def verify_student_math(row: ParsedStudentRow, divisor: int) -> ParsedStudentRow:
    """Matematiksel Sağlama Kilidi: Doğru - (Yanlış / divisor) = Net ve soru sayısı kontrolü."""
    warnings: list[str] = []
    computed_total_net = 0.0

    for subj in row.subjectScores:
        expected_net = calculate_net(subj.correct, subj.wrong, divisor)
        if subj.net is None:
            subj.net = expected_net
        elif abs(subj.net - expected_net) > 0.05:
            warnings.append(
                f"{subj.subjectName}: PDF neti ({subj.net}) ile hesaplanan net ({expected_net}) uyuşmuyor."
            )

        if subj.expectedQuestionCount is not None:
            total_answered = subj.correct + subj.wrong + subj.empty
            if total_answered != subj.expectedQuestionCount:
                warnings.append(
                    f"{subj.subjectName}: D+Y+B ({total_answered}) != Beklenen ({subj.expectedQuestionCount})."
                )

        computed_total_net += subj.net

    computed_total_net = round(computed_total_net, 2)
    if row.totalNet == 0.0 and computed_total_net != 0.0:
        row.totalNet = computed_total_net
    elif row.subjectScores and abs(row.totalNet - computed_total_net) > 0.15:
        warnings.append(
            f"Toplam net ({row.totalNet}) ile ders netleri toplamı ({computed_total_net}) uyuşmuyor."
        )

    row.mathWarnings = warnings
    row.hasMathError = len(warnings) > 0
    return row


PDF_PAGE_CHUNK = 6


def iter_pdf_pages(pdf_bytes: bytes, chunk: int = PDF_PAGE_CHUNK):
    """pdfplumber sayfalarını küçük parçalar halinde açıp kapatarak verir.

    pdfplumber bir belgeyi açık tuttuğu sürece sayfa başına RAM biriktirir (54 sayfada ~690 MB).
    Her parçada belgeyi kapatıp yeniden açmak bellek kullanımını sabit tutar (~125 MB).
    """
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        total = len(pdf.pages)
    for start in range(0, total, chunk):
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            for i in range(start, min(start + chunk, total)):
                page = pdf.pages[i]
                yield i, page
                page.flush_cache()
        gc.collect()


def extract_pages_text(pdf_bytes: bytes) -> tuple[list[str], str]:
    """Her sayfanın metnini düşük RAM (PyMuPDF) ile çıkarır; metin yoksa 'scanned' döner."""
    pages_text: list[str] = []
    if fitz is not None:
        with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
            for page in doc:
                pages_text.append(page.get_text("text") or "")
    else:
        for _idx, page in iter_pdf_pages(pdf_bytes):
            pages_text.append(page.extract_text() or "")
    gc.collect()

    if sum(len(t.strip()) for t in pages_text) >= 60:
        return pages_text, "pdfplumber"
    return pages_text, "scanned"


# ----------------------------------------------------------------------------
# Biçim 1: "SONUÇ BELGESİ" (iki sütunlu bireysel karne - Retro Kurumsal vb.)
# ----------------------------------------------------------------------------
SUBJECT_LINE_RE = re.compile(
    r"^(Türkçe|SOSYAL BİLGİLER|Sosyal Bilgiler|T\.C\.\s*İnkılap Tarihi(?:\s*ve\s*Atatürkçülük)?|"
    r"Din K\.?\s*ve\s*A\.?B\.?|Din Kültürü|İngilizce|Matematik|Fen Bilimleri|Fen)\s+"
    r"(\d+)\s+(\d+)\s+(\d+)\s+(-?\d+(?:[.,]\d+)?)",
    re.IGNORECASE,
)
TOTAL_LINE_RE = re.compile(
    r"^Toplam:\s*(\d+)\s+(\d+)\s+(\d+)\s+(-?\d+(?:[.,]\d+)?)", re.IGNORECASE
)
STUDENT_HEADER_RE = re.compile(
    r"^(.+?)\s+(\d{1,6})\s+(\d{1,2}\s*-\s*[A-Za-zÇĞİÖŞÜçğıöşü]+)\b"
)
TOPIC_HEADER_RE = re.compile(r"\bS\s+D\s+Y\s+B\s*%")
TOPIC_ROW_RE = re.compile(r"^(.*\S)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$")
JUNK_LINE_RE = re.compile(
    r"DERSLERE|RETRO|KURUMSAL|Sözel|özel \(|Sayısal|ayısal|Cevap|Soru No|Powered by|^\d{1,3}$",
    re.IGNORECASE,
)
GARBLED_RE = re.compile(r"[A-Za-zÇĞİÖŞÜçğıöşü]\d+[A-Za-zÇĞİÖŞÜçğıöşü]")


def parse_sonuc_belgesi_pdf(
    pdf_bytes: bytes, divisor: int
) -> tuple[list[ParsedStudentRow], str]:
    """İki sütunlu 'SONUÇ BELGESİ' sayfalarını sütunları ayırarak ayrıştırır."""
    students: list[ParsedStudentRow] = []
    detected_title = ""

    if pdf_bytes:
        for page_idx, page in iter_pdf_pages(pdf_bytes):
            full_text = page.extract_text() or ""
            if not re.search(r"sonu[cç]\s+belges[iİı]", full_text, re.IGNORECASE) or "DERSLERE" not in full_text.upper():
                page.flush_cache()
                continue

            first_line = full_text.splitlines()[0] if full_text else ""
            if not detected_title:
                parts = re.split(r"belges[iİı]", first_line, maxsplit=1, flags=re.IGNORECASE)
                if len(parts) > 1 and parts[1].strip():
                    detected_title = parts[1].strip()

            split_x = page.width * 0.515
            left_lines = [
                ln.strip()
                for ln in (page.crop((0, 0, split_x, page.height)).extract_text() or "").splitlines()
                if ln.strip()
            ]
            right_lines = [
                ln.strip()
                for ln in (page.crop((split_x, 0, page.width, page.height)).extract_text() or "").splitlines()
                if ln.strip()
            ]

            # --- Sol sütun: öğrenci bilgisi + ders tablosu ---
            raw_name = student_no = raw_class = ""
            for i, ln in enumerate(left_lines):
                if "Öğrenci" in ln and "Numara" in ln and i + 1 < len(left_lines):
                    m = STUDENT_HEADER_RE.match(left_lines[i + 1])
                    if m:
                        raw_name = m.group(1).strip()
                        student_no = m.group(2).strip()
                        raw_class = re.sub(r"\s+", "", m.group(3)).upper()
                    break
            if not raw_name:
                continue

            subject_scores: list[SubjectScoreInput] = []
            total_net = 0.0
            for ln in left_lines:
                sm = SUBJECT_LINE_RE.match(ln)
                if sm:
                    raw_subj, q_str, c_str, w_str, net_str = sm.groups()
                    q_cnt, c, w = int(q_str), int(c_str), int(w_str)
                    subject_scores.append(
                        SubjectScoreInput(
                            subjectName=normalize_subject_name(raw_subj),
                            correct=c,
                            wrong=w,
                            empty=max(0, q_cnt - c - w),
                            net=to_float(net_str),
                            expectedQuestionCount=q_cnt,
                        )
                    )
                    continue
                tm = TOTAL_LINE_RE.match(ln)
                if tm:
                    total_net = to_float(tm.group(4))

            # --- Sağ sütun: kazanım/konu tablosu (başlık sırası = ders sırası) ---
            subject_order = [s.subjectName for s in subject_scores]
            topic_agg: dict[tuple[str, str], list[int]] = {}
            subj_idx = -1
            buffer: list[str] = []

            for ln in right_lines:
                if TOPIC_HEADER_RE.search(ln):
                    subj_idx += 1
                    buffer = []
                    continue
                if subj_idx < 0 or subj_idx >= len(subject_order):
                    continue
                if JUNK_LINE_RE.search(ln):
                    buffer = []
                    continue

                rm = TOPIC_ROW_RE.match(ln)
                if rm:
                    text_part, s_str, d_str, y_str, _pct = rm.groups()
                    full_topic = " ".join([*buffer[-2:], text_part]).strip()
                    buffer = []
                    if GARBLED_RE.search(full_topic):
                        continue  # üst üste binmiş (okunamaz) satır
                    s_cnt, d_cnt, y_cnt = int(s_str), int(d_str), int(y_str)
                    key = (subject_order[subj_idx], full_topic)
                    agg = topic_agg.setdefault(key, [0, 0, 0])
                    agg[0] += d_cnt
                    agg[1] += y_cnt
                    agg[2] += max(0, s_cnt - d_cnt - y_cnt)
                else:
                    buffer.append(ln)

            topic_details = [
                TopicResultInput(
                    rawTopicName=topic,
                    subjectName=subj,
                    correct=v[0],
                    wrong=v[1],
                    empty=v[2],
                )
                for (subj, topic), v in topic_agg.items()
            ]

            row = ParsedStudentRow(
                rowIndex=len(students) + 1,
                studentNo=student_no,
                rawFullName=raw_name,
                rawClassName=raw_class,
                totalNet=total_net,
                subjectScores=subject_scores,
                topicDetails=topic_details,
            )
            students.append(verify_student_math(row, divisor))
            page.flush_cache()
            if page_idx % 10 == 9:
                gc.collect()

    return students, detected_title


# ----------------------------------------------------------------------------
# Biçim 2: "ÖĞRENCİ SINAV SONUÇ BELGESİ" (Fenomen vb.)
# ----------------------------------------------------------------------------
def parse_fenomen_pages(
    pages_text: list[str], divisor: int
) -> tuple[list[ParsedStudentRow], str]:
    students: list[ParsedStudentRow] = []
    detected_exam_title = ""

    name_before_puan_re = re.compile(r"^(.+?)\s+PUAN\b", re.IGNORECASE)
    class_no_re = re.compile(
        r"\b(\d{1,2})\s*/\s*([A-Za-zÇĞİÖŞÜçğıöşü]+)\s*-\s*(\d{1,6})\b"
    )
    subj_score_re = re.compile(
        r"Doğru:\s*(\d+)\s+Yanlış:\s*(\d+)\s+Boş:\s*(\d+)\s+Net:\s*(-?\d+(?:[.,]\d+)?)\s+([A-ZÇĞİÖŞÜa-zçğıöşü.\s]+?)(?:\([A-Z]\))?\s*$",
        re.IGNORECASE,
    )
    question_kazanim_re = re.compile(
        r"(?:^|\s)\d{1,2}\s+[A-E]\s+(?:[A-E]\s+)?([+\-])?\s*([A-ZÇĞİÖŞÜ]{1,5}\.[A-ZÇĞİÖŞÜ0-9.]+\.)\s+(.+)$"
    )

    for page_text in pages_text:
        if not re.search(
            r"öğrenc[iİı]\s+s[iı]nav\s+sonu[cç]\s+belges[iİı]",
            page_text,
            re.IGNORECASE,
        ):
            continue

        lines = [ln.strip() for ln in page_text.splitlines() if ln.strip()]
        if not detected_exam_title and len(lines) >= 2:
            detected_exam_title = lines[1].strip()

        raw_name = student_no = raw_class = ""
        subject_scores: list[SubjectScoreInput] = []
        topic_agg: dict[tuple[str, str], dict[str, int]] = {}
        current_subject = ""

        for ln in lines:
            if not raw_name:
                nm = name_before_puan_re.match(ln)
                if nm:
                    raw_name = nm.group(1).strip()

            if not raw_class:
                cm = class_no_re.search(ln)
                if cm:
                    raw_class = f"{cm.group(1)}-{cm.group(2).upper()}"
                    student_no = cm.group(3).strip()

            sm = subj_score_re.search(ln)
            if sm:
                c_str, w_str, b_str, net_str, raw_subj = sm.groups()
                c, w, b = int(c_str), int(w_str), int(b_str)
                current_subject = normalize_subject_name(raw_subj)
                subject_scores.append(
                    SubjectScoreInput(
                        subjectName=current_subject,
                        correct=c,
                        wrong=w,
                        empty=b,
                        net=to_float(net_str),
                        expectedQuestionCount=c + w + b,
                    )
                )
                continue

            if current_subject:
                qm = question_kazanim_re.search(ln)
                if qm:
                    sign, _code, topic_text = qm.groups()
                    key = (current_subject, topic_text.strip())
                    counts = topic_agg.setdefault(key, {"c": 0, "w": 0, "e": 0})
                    if sign == "+":
                        counts["c"] += 1
                    elif sign == "-":
                        counts["w"] += 1
                    else:
                        counts["e"] += 1

        if not raw_name:
            continue

        row = ParsedStudentRow(
            rowIndex=len(students) + 1,
            studentNo=student_no,
            rawFullName=raw_name,
            rawClassName=raw_class,
            totalNet=round(sum(s.net or 0.0 for s in subject_scores), 2),
            subjectScores=subject_scores,
            topicDetails=[
                TopicResultInput(
                    rawTopicName=topic,
                    subjectName=subj,
                    correct=v["c"],
                    wrong=v["w"],
                    empty=v["e"],
                )
                for (subj, topic), v in topic_agg.items()
            ],
        )
        students.append(verify_student_math(row, divisor))

    return students, detected_exam_title


# ----------------------------------------------------------------------------
# Biçim 3: "OKUL NET LİSTESİ" (özet liste; konu bilgisi yok)
# ----------------------------------------------------------------------------
LIST_ROW_RE = re.compile(
    r"^\d+\s+(\d{1,6})\s+(.+?)\s+(\d{1,2}-[A-Za-zÇĞİÖŞÜ]+)\s+"
    r"((?:\d+\s+\d+\s+-?\d+,\d{2}\s+){6})"
    r"(\d+)\s+(\d+)\s+(-?\d+,\d{2})"
)
LIST_SUBJECTS = [
    "Türkçe",
    "Sosyal Bilgiler",
    "Din Kültürü",
    "İngilizce",
    "Matematik",
    "Fen Bilimleri",
]


def parse_net_list_pages(
    pages_text: list[str], divisor: int
) -> list[ParsedStudentRow]:
    rows: list[ParsedStudentRow] = []
    for page_text in pages_text:
        for ln in page_text.splitlines():
            m = LIST_ROW_RE.match(ln.strip())
            if not m:
                continue
            student_no, name, cls_name, nums, _td, _ty, total_net = m.groups()
            vals = nums.split()
            scores: list[SubjectScoreInput] = []
            for i, subj in enumerate(LIST_SUBJECTS):
                d, y, n = int(vals[i * 3]), int(vals[i * 3 + 1]), to_float(vals[i * 3 + 2])
                scores.append(
                    SubjectScoreInput(subjectName=subj, correct=d, wrong=y, empty=0, net=n)
                )
            row = ParsedStudentRow(
                rowIndex=len(rows) + 1,
                studentNo=student_no,
                rawFullName=name.strip(),
                rawClassName=cls_name.upper(),
                totalNet=to_float(total_net),
                subjectScores=scores,
            )
            rows.append(verify_student_math(row, divisor))
    return rows


# ----------------------------------------------------------------------------
# Evrensel yedek: Gemini (her tasarımı okur; sayfa grupları halinde, paralel)
# ----------------------------------------------------------------------------
AI_ENABLED = os.getenv("AI_ENABLED", "true").strip().lower() != "false"
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
GEMINI_BATCH_PAGES = 2
GEMINI_PARALLEL = 1
GEMINI_MAX_PAGES_PER_PDF = 80
GEMINI_DAILY_MAX_PDFS = 5
GEMINI_WEEKLY_MAX_PDFS = 15
GEMINI_DAILY_MAX_MESSAGES = 30
GEMINI_WEEKLY_MAX_MESSAGES = 100
MAX_PDF_BYTES = 20 * 1024 * 1024  # 20 MB
AI_USAGE_PATH = os.path.join(os.path.dirname(__file__), "ai_usage.json")


def check_and_record_ai_quota(page_count: int) -> Optional[str]:
    """Maliyet ve aşım koruması: sayfa, günlük ve haftalık PDF limitlerini denetler."""
    if not AI_ENABLED:
        return "AI okuyucu güvenlik nedeniyle devre dışı bırakıldı (AI_ENABLED=false)."
    if page_count > GEMINI_MAX_PAGES_PER_PDF:
        return f"Güvenlik limiti: AI okuyucu tek seferde en fazla {GEMINI_MAX_PAGES_PER_PDF} sayfa işler (bu PDF {page_count} sayfa)."

    from datetime import datetime, timedelta

    now = datetime.now()
    today_key = now.strftime("%Y-%m-%d")
    week_ago = now - timedelta(days=7)

    usage_data: dict[str, Any] = {}
    if os.path.exists(AI_USAGE_PATH):
        try:
            usage_data = json.load(open(AI_USAGE_PATH, encoding="utf-8"))
        except Exception:
            usage_data = {}
    history: list[str] = usage_data.get("calls", [])

    # Son 7 gün dışındakileri temizle
    recent = [
        ts for ts in history
        if datetime.fromisoformat(ts) >= week_ago
    ]
    today_count = sum(1 for ts in recent if ts.startswith(today_key))

    if today_count >= GEMINI_DAILY_MAX_PDFS:
        return f"Güvenlik limiti: Günlük AI PDF limiti ({GEMINI_DAILY_MAX_PDFS}) doldu."
    if len(recent) >= GEMINI_WEEKLY_MAX_PDFS:
        return f"Güvenlik limiti: Haftalık AI PDF limiti ({GEMINI_WEEKLY_MAX_PDFS}) doldu."

    recent.append(now.isoformat(timespec="seconds"))
    usage_data["calls"] = recent
    with open(AI_USAGE_PATH, "w", encoding="utf-8") as f:
        json.dump(usage_data, f, ensure_ascii=False, indent=2)
    return None

GEMINI_SCHEMA_TEXT = (
    '{"students": [{"studentNo": "", "rawFullName": "", "rawClassName": "", "totalNet": 0.0, '
    '"subjectScores": [{"subjectName": "", "correct": 0, "wrong": 0, "empty": 0, "net": 0.0}], '
    '"topicDetails": [{"rawTopicName": "", "subjectName": "", "correct": 0, "wrong": 0, "empty": 0}]}]}'
)


def gemini_prompt(curriculum_type: str, divisor: int) -> str:
    return (
        f"Bu bir Türkiye ortaokul/LGS ({curriculum_type}) deneme sınavı sonuç belgesinin bir bölümüdür. "
        "Bu bölümdeki HER ÖĞRENCİYİ çıkar. Öğrenci olmayan satırları (genel ortalama, okul ortalaması, "
        "başlık, dereceler, grafik) ATLA. "
        f"Yanlış götürme katsayısı {divisor}. Sayıları aynen PDF'teki gibi yaz, uydurma. "
        "subjectName için şunlardan birini kullan: Türkçe, Matematik, Fen Bilimleri, Sosyal Bilgiler, "
        "T.C. İnkılap Tarihi, Din Kültürü, İngilizce. "
        "Konu/kazanım doğru-yanlış tablosu varsa topicDetails içine ekle (kazanım adını tam yaz), yoksa boş dizi bırak. "
        "Öğrenci yoksa {\"students\": []} döndür. Yalnızca JSON döndür. "
        f"Şema: {GEMINI_SCHEMA_TEXT}"
    )


def render_pages_png_b64(pdf_bytes: bytes, indices: list[int]) -> list[str]:
    out: list[str] = []
    if fitz is None:
        raise RuntimeError("Sayfa görseli üretmek için PyMuPDF yüklü değil.")
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        mat = fitz.Matrix(1.4, 1.4)
        for i in indices:
            pix = doc[i].get_pixmap(matrix=mat, alpha=False)
            out.append(base64.b64encode(pix.tobytes("png")).decode("utf-8"))
    gc.collect()
    return out


async def gemini_call(
    client: httpx.AsyncClient, api_key: str, parts: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0,
            "maxOutputTokens": 16384,
        },
    }
    last_error = ""
    for attempt in range(3):
        try:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                return json.loads(text).get("students", [])
            last_error = f"HTTP {resp.status_code}: {resp.text[:200]}"
            if resp.status_code in (429, 500, 502, 503, 504):
                await asyncio.sleep(2 * (attempt + 1))
                continue
            break
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)
            await asyncio.sleep(1)
    raise RuntimeError(last_error or "Gemini yanıt vermedi")


async def parse_with_gemini(
    pdf_bytes: bytes,
    pages_text: list[str],
    scanned: bool,
    curriculum_type: str,
    divisor: int,
) -> tuple[list[ParsedStudentRow], str]:
    """Döner: (öğrenciler, hata_mesajı). Hata yoksa mesaj boştur."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return [], "NO_GEMINI_KEY"

    total_pages = len(pages_text)
    quota_err = check_and_record_ai_quota(total_pages)
    if quota_err:
        return [], quota_err
    batch_size = GEMINI_BATCH_PAGES if scanned else 6
    parallel_limit = GEMINI_PARALLEL if scanned else 4
    batches = [
        list(range(i, min(i + batch_size, total_pages)))
        for i in range(0, total_pages, batch_size)
    ]
    prompt = gemini_prompt(curriculum_type, divisor)
    sem = asyncio.Semaphore(parallel_limit)
    errors: list[str] = []

    async with httpx.AsyncClient(timeout=180.0) as client:

        async def run_batch(indices: list[int]) -> list[dict[str, Any]]:
            async with sem:
                parts: list[dict[str, Any]] = [{"text": prompt}]
                if scanned:
                    try:
                        for b64 in render_pages_png_b64(pdf_bytes, indices):
                            parts.append({"inline_data": {"mime_type": "image/png", "data": b64}})
                    except Exception as exc:  # noqa: BLE001
                        errors.append(f"Sayfa görüntüsü oluşturulamadı: {exc}")
                        return []
                else:
                    text = "\n\n".join(
                        f"--- SAYFA {i + 1} ---\n{pages_text[i]}" for i in indices if pages_text[i].strip()
                    )
                    if not text.strip():
                        return []
                    parts.append({"text": text})
                try:
                    return await gemini_call(client, api_key, parts)
                except Exception as exc:  # noqa: BLE001
                    errors.append(str(exc))
                    return []

        results = await asyncio.gather(*(run_batch(b) for b in batches))

    merged: dict[str, ParsedStudentRow] = {}
    for items in results:
        for item in items:
            try:
                name = str(item.get("rawFullName") or "").strip()
                if not name:
                    continue
                no = str(item.get("studentNo") or "").strip()
                key = f"{no}|{fold(name)}"
                subjects = [
                    SubjectScoreInput(
                        subjectName=normalize_subject_name(str(s.get("subjectName") or "")),
                        correct=int(s.get("correct") or 0),
                        wrong=int(s.get("wrong") or 0),
                        empty=int(s.get("empty") or 0),
                        net=float(s["net"]) if s.get("net") is not None else None,
                    )
                    for s in (item.get("subjectScores") or [])
                    if isinstance(s, dict) and s.get("subjectName")
                ]
                topics = [
                    TopicResultInput(
                        rawTopicName=str(t.get("rawTopicName") or "").strip(),
                        subjectName=normalize_subject_name(str(t.get("subjectName") or "")),
                        correct=int(t.get("correct") or 0),
                        wrong=int(t.get("wrong") or 0),
                        empty=int(t.get("empty") or 0),
                    )
                    for t in (item.get("topicDetails") or [])
                    if isinstance(t, dict) and t.get("rawTopicName")
                ]
                if key in merged:
                    row = merged[key]
                    known = {s.subjectName for s in row.subjectScores}
                    row.subjectScores += [s for s in subjects if s.subjectName not in known]
                    seen = {(t.subjectName, t.rawTopicName) for t in row.topicDetails}
                    row.topicDetails += [t for t in topics if (t.subjectName, t.rawTopicName) not in seen]
                else:
                    merged[key] = ParsedStudentRow(
                        rowIndex=0,
                        studentNo=no,
                        rawFullName=name,
                        rawClassName=str(item.get("rawClassName", "")).strip().upper(),
                        totalNet=float(item.get("totalNet", 0.0) or 0.0),
                        subjectScores=subjects,
                        topicDetails=topics,
                    )
            except Exception:  # noqa: BLE001
                continue

    rows: list[ParsedStudentRow] = []
    for idx, row in enumerate(merged.values(), start=1):
        row.rowIndex = idx
        rows.append(verify_student_math(row, divisor))

    error_text = "" if rows else (errors[0] if errors else "Gemini bu PDF'te öğrenci bulamadı.")
    return rows, error_text


# ----------------------------------------------------------------------------
# API
# ----------------------------------------------------------------------------
@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "geminiConfigured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "geminiModel": GEMINI_MODEL,
    }


@app.post("/api/parse-pdf", response_model=ParsePdfResponse, dependencies=[Depends(verify_backend_secret)])
async def parse_pdf(
    file: UploadFile = File(...),
    curriculumType: str = Form("LGS_8"),
    wrongPenaltyDivisor: int = Form(3),
    examTitle: str = Form(""),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Lütfen geçerli bir PDF dosyası yükleyin.")

    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Yüklenen PDF dosyası boş.")
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF boyutu en fazla 20 MB olabilir.")
    if not pdf_bytes.lstrip().startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Geçersiz dosya içeriği (gerçek PDF değil).")

    pages_text, method = extract_pages_text(pdf_bytes)
    students: list[ParsedStudentRow] = []
    detected_title = ""
    parser_note = ""

    if method == "pdfplumber":
        # Bilinen biçimleri sırayla dene; DERSLERE başlığı yoksa ağır iki sütunlu pdfplumber taramasını atla!
        if any("DERSLERE" in p.upper() for p in pages_text[:5]):
            students, detected_title = parse_sonuc_belgesi_pdf(pdf_bytes, wrongPenaltyDivisor)
            if students:
                method = "pdfplumber:sonuc-belgesi"
        if not students:
            students, detected_title = parse_fenomen_pages(pages_text, wrongPenaltyDivisor)
            if students:
                method = "pdfplumber:ogrenci-sinav-sonuc-belgesi"
        if not students:
            students = parse_net_list_pages(pages_text, wrongPenaltyDivisor)
            if students:
                method = "pdfplumber:net-listesi"

    if not students:
        scanned = method == "scanned"
        gem_students, gem_error = await parse_with_gemini(
            pdf_bytes, pages_text, scanned, curriculumType, wrongPenaltyDivisor
        )
        # Metin tabanlı Gemini sonucu boş dönerse görsel (PNG) okumayı da dene
        if not gem_students and not scanned and gem_error != "NO_GEMINI_KEY" and not gem_error.startswith("Güvenlik limiti"):
            gem_students, gem_error = await parse_with_gemini(
                pdf_bytes, pages_text, True, curriculumType, wrongPenaltyDivisor
            )
            scanned = True
        if gem_students:
            students = gem_students
            method = "gemini_vision" if scanned else "gemini_text"
        else:
            parser_note = gem_error

    resolved_title = (
        examTitle.strip()
        or detected_title
        or os.path.splitext(file.filename)[0]
    )
    return ParsePdfResponse(
        examTitle=resolved_title,
        curriculumType=curriculumType,
        extractionMethod=method,
        pageCount=len(pages_text),
        students=students,
        rawTextPreview="\n".join(pages_text[:2])[:1500],
        parserNote=parser_note,
    )


@app.post("/api/verify-math", response_model=list[ParsedStudentRow], dependencies=[Depends(verify_backend_secret)])
def verify_math_batch(rows: list[ParsedStudentRow], wrongPenaltyDivisor: int = 3):
    return [verify_student_math(row, wrongPenaltyDivisor) for row in rows]


class ParentMessageRequest(BaseModel):
    studentName: str
    className: str
    examSummaries: list[str] = []
    gainedTopics: list[str] = []
    regressedTopics: list[str] = []
    chronicTopics: list[str] = []
    hwRate: int = 0
    counselorNote: str = ""


@app.post("/api/parent-message", dependencies=[Depends(verify_backend_secret)])
async def generate_parent_message(req: ParentMessageRequest):
    """Veliye iletilmek üzere Gemini AI ile kişiselleştirilmiş, yapıcı veli bilgilendirme mesajı üretir."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()

    fallback_parts = [
        f"Sayın Velimiz, {req.className} sınıfı öğrencimiz {req.studentName}'nın akademik gelişim özetini sizinle paylaşmak isteriz.",
    ]
    if req.examSummaries:
        fallback_parts.append(f"Son deneme performansı: {', '.join(req.examSummaries[-3:])}.")
    if req.gainedTopics:
        fallback_parts.append(f"Gelişim gösterdiği konular: {', '.join(req.gainedTopics[:4])}.")
    if req.regressedTopics or req.chronicTopics:
        focus = [*req.regressedTopics[:3], *req.chronicTopics[:3]]
        fallback_parts.append(f"Bu hafta öncelikli tekrar etmemiz gereken konular: {', '.join(focus)}.")
    fallback_parts.append(f"Haftalık ödev tamamlama oranı %{req.hwRate} seviyesindedir.")
    if req.counselorNote.strip():
        fallback_parts.append(f"Rehberlik değerlendirmemiz: {req.counselorNote.strip()}")
    fallback_parts.append("Düzenli takip ve desteğiniz için teşekkür eder, başarılar dileriz.")
    fallback_msg = " ".join(fallback_parts)

    if not api_key or not AI_ENABLED:
        return {"message": fallback_msg, "source": "template"}

    # Veli mesajı maliyet koruması (günlük 30, haftalık 100 limit; aşılırsa ücretsiz şablona döner)
    from datetime import datetime, timedelta
    now = datetime.now()
    today_key = now.strftime("%Y-%m-%d")
    week_ago = now - timedelta(days=7)
    usage_data: dict[str, Any] = {}
    if os.path.exists(AI_USAGE_PATH):
        try:
            usage_data = json.load(open(AI_USAGE_PATH, encoding="utf-8"))
        except Exception:
            usage_data = {}
    msg_recent = [
        ts for ts in usage_data.get("message_calls", [])
        if datetime.fromisoformat(ts) >= week_ago
    ]
    msg_today = sum(1 for ts in msg_recent if ts.startswith(today_key))
    if msg_today >= GEMINI_DAILY_MAX_MESSAGES or len(msg_recent) >= GEMINI_WEEKLY_MAX_MESSAGES:
        return {"message": fallback_msg, "source": "template"}
    msg_recent.append(now.isoformat(timespec="seconds"))
    usage_data["message_calls"] = msg_recent
    with open(AI_USAGE_PATH, "w", encoding="utf-8") as f:
        json.dump(usage_data, f, ensure_ascii=False, indent=2)

    prompt = (
        "Sen bir ortaokul/LGS dershanesinde deneyimli bir rehber öğretmensin. "
        "Aşağıdaki verilere göre öğrenci velisine WhatsApp/karne üzerinden iletilebilecek, "
        "kibar, yapıcı, motive edici ve somut yönlendirmeler içeren kısa bir Türkçe bilgilendirme mesajı yaz (en fazla 5-6 cümle). "
        "Başında 'Sayın Velimiz,' diye başla. Markdown veya madde işareti kullanma, akıcı paragraf olsun.\n\n"
        f"Öğrenci: {req.studentName} ({req.className})\n"
        f"Denemeler: {', '.join(req.examSummaries) or 'Henüz yok'}\n"
        f"Geliştirdiği Konular: {', '.join(req.gainedTopics[:5]) or 'Yok'}\n"
        f"Gerileyen Konular: {', '.join(req.regressedTopics[:5]) or 'Yok'}\n"
        f"Sürekli Hatalı Konular: {', '.join(req.chronicTopics[:5]) or 'Yok'}\n"
        f"Haftalık Ödev Tamamlama: %{req.hwRate}\n"
        f"Rehber Öğretmen Notu: {req.counselorNote or 'Yok'}"
    )

    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.6, "maxOutputTokens": 600},
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                text = (
                    resp.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
                )
                if text:
                    return {"message": text, "source": "gemini"}
    except Exception:
        pass

    return {"message": fallback_msg, "source": "template"}
