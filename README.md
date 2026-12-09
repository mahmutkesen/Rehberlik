# Dershane — Öğrenci Gelişim, PDF Deneme Analiz & Rehberlik Takip Sistemi

Ortaokul ve LGS (**5, 6, 7 ve 8. sınıflar**) düzeyindeki dershaneler için geliştirilmiş; **hibrit PDF deneme ayrıştırma (PyMuPDF + pdfplumber + Gemini AI)**, akıllı öğrenci/konu eşleştirme, konu kazanım-gerileme analitiği, acil rehberlik takibi ve yazdırılabilir A4 veli karnesi sunan uçtan uca **Full-Stack** web uygulaması.

---

## Sistem Mimarisi

```mermaid
flowchart LR
    U[Rehber Öğretmen Tarayıcısı] -->|HTTPS + HMAC Oturum Çerezi| V[Next.js 16 Frontend & API - Vercel]
    V -->|Okuma / Yazma| F[(Firebase Firestore)]
    V -->|10 dk İmzalı X-Parser-Token| U
    U -->|Doğrudan PDF Yükleme + X-Parser-Token| R[FastAPI PDF & AI Servisi - Render]
    V -->|Sunucu Proxy + X-API-Secret| R
    R -->|Bilinmeyen / Taranmış PDF + Veli Mesajı| G[Google Gemini 3.5 Flash-Lite]
```

### Öne Çıkan Mühendislik Çözümleri
- **Hibrit PDF Ayrıştırma & Maliyet Koruması:** Tanınan deneme formatları (`SONUÇ BELGESİ`, `Fenomen`, `Okul Net Listesi`) yerel olarak **\$0** maliyetle ayrıştırılır. Yalnızca bilinmeyen veya taranmış PDF'lerde **Gemini 3.5 Flash-Lite** (metin → gerekirse Vision) devreye girer. Firestore tabanlı **günlük 5 / haftalık 20 PDF** kotası ve canlı sayaç içerir.
- **512 MB RAM Optimizasyonu:** Çok sayfalı PDF'lerde `pdfplumber`'ın sayfa önbelleği biriktirmesiyle oluşan ~690 MB bellek tüketimi, `PyMuPDF` + 6'şar sayfalık parça okuma (`iter_pdf_pages`) ile **151 MB** tepe belleğe düşürüldü.
- **Vercel 60 sn / 4.5 MB Sınırını Aşan Güvenli Yükleme:** Giriş yapmış yöneticiye Next.js sunucusu tarafından 10 dakika geçerli **HMAC-SHA256** imzalı `X-Parser-Token` üretilir; büyük PDF'ler Vercel zaman aşımına (`504`) takılmadan doğrudan Render backend'ine yüklenir.
- **Türkçe Bulanık Eşleştirme (Fuzzy Matching):** Ters yazılmış (`SOYAD AD`), boşluksuz/bölünmüş veya harf hatalı optik öğrenci adları (`Levenshtein` + kelime permütasyonu + ortak soyad / kardeş koruması) ile otomatik eşleştirilir; yüksek güvenli mükerrerler otomatik birleştirilir.
- **İyimser Arayüz & Sıralı Kuyruk:** Öğrenci birleştirme, silme ve şube değiştirme işlemleri `0 ms` arayüz tepkisi ve sıralı işlem kuyruğuyla yarış durumu (*race condition*) olmadan Firestore'a işlenir.

---

## Temel Özellikler

- **Acil Görüşme & Rehberlik Panosu:** Net düşüşü, konu gerilemesi veya düşük ödev tamamlama oranına göre öğrencileri otomatik işaretler; *Acil Görüşülecekler*, *Görüşülenler* ve *Tüm Öğrenciler* sekmeleri arasında tek tıkla geçiş sağlar.
- **Akıllı PDF Yükleme & Önizleme:** Matematiksel `Doğru / Yanlış / Boş / Net` sağlaması, MEB müfredat konu eşleştirme, toplu hızlı öğrenci oluşturma (`/api/students/bulk`), yüklenen denemeleri silme ve günlük/haftalık hak sayacı.
- **Öğrenci Gelişim Kokpiti:** Deneme net trend grafiği, ders bazlı detaylar, 4'lü konu analiz matrisi (*Geliştirdikleri, Geriledikleri, Kronik Hatalar, Güçlü Konular*), düzenlenebilir ödev reçetesi, kitap atama ve Pazartesi–Pazar devirli haftalık görev takibi.
- **AI Destekli A4 Veli Karnesi:** Ders bazlı SVG grafikler, konu özetleri ve rehberlikçinin düzenleyebileceği Gemini destekli kişiselleştirilmiş Türkçe veli bilgilendirme mesajı.
- **Liderlik Tablosu:** Hem kademe geneli (*Tüm 5., 6., 7., 8. Sınıflar*) hem şube bazlı sıralama; *Başarı Oranı*, *En Çok Deneme + En Yüksek Net*, *Ortalama Net*, *Katıldığı Deneme* ve tek deneme bazlı sıralama.
- **Güvenlik:** HMAC-SHA256 imzalı `HttpOnly` oturum çerezleri, tüm `/api/*` uçlarında middleware koruması, IP bazlı brute-force kilidi, sıkı CORS, 20 MB / `%PDF` dosya doğrulaması.

---

## Teknoloji Yığını

| Katman | Teknolojiler |
| :--- | :--- |
| **Frontend & API** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Recharts, Lucide |
| **Backend (PDF/AI)** | Python 3.11, FastAPI, Uvicorn, PyMuPDF (`fitz`), pdfplumber, httpx |
| **Yapay Zekâ** | Google Gemini API (`gemini-3.5-flash-lite`) |
| **Veritabanı** | Firebase Firestore (`firebase-admin`) + yerel geliştirme için JSON yedeği |
| **Dağıtım (Deploy)** | Vercel (Frontend) + Render (Python Backend) + Firebase (Spark) |

---

## Proje Yapısı

```text
dershane/
├── frontend/
│   └── src/
│       ├── app/
│       │   ├── page.tsx                  # Ana Pano / Acil Görüşme
│       │   ├── pdf-upload/page.tsx       # PDF Yükleme, Önizleme, Kota Sayacı & Deneme Silme
│       │   ├── students/page.tsx         # Öğrenci Listesi, Şube Yönetimi & Mükerrer Birleştirme
│       │   ├── students/[id]/page.tsx    # Öğrenci Kokpiti, Haftalık Ödev & AI Veli Mesajı
│       │   ├── leaderboard/page.tsx      # Kademe & Şube Liderlik Tablosu
│       │   ├── curriculum/page.tsx       # Sınıflar, Kitaplar & MEB Müfredatı
│       │   ├── management/page.tsx       # Rehberlik Eşik Ayarları
│       │   └── api/                      # Next.js Sunucu API Rotaları (Firestore & Proxy)
│       ├── components/                   # AppShell, A4ReportCard
│       ├── context/                      # AppDataContext
│       ├── data/                         # 5-8. Sınıf MEB Müfredat & Başlangıç Şablonu
│       ├── lib/                          # serverStore (Firestore), authSession, analytics, matchers
│       └── middleware.ts                 # HMAC Oturum & Güvenlik Başlıkları
└── backend/
    ├── main.py                           # FastAPI PDF Ayrıştırıcı & Gemini AI Servisi
    ├── requirements.txt                  # Python Bağımlılıkları
    └── .python-version                   # Python 3.11.11
```

---

## Yerel Kurulum

### 1. Backend (Python FastAPI)
```bash
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env   # GEMINI_API_KEY değerinizi ekleyin
uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend (Next.js)
```bash
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Uygulama `http://localhost:3000` adresinde açılır. Firebase ortam değişkenleri tanımlı değilse geliştirme ortamında yerel `frontend/data/db.json` kullanılır; canlıda (`Vercel`) `FIREBASE_SERVICE_ACCOUNT_JSON` girildiğinde otomatik olarak **Firebase Firestore**'a bağlanır.

---

## Canlı Ortam Değişkenleri

**Vercel (`frontend`):**
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`
- `SESSION_SECRET`
- `PARSER_API_URL` (Render servis adresi)
- `BACKEND_API_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_JSON`

**Render (`backend`):**
- `GEMINI_API_KEY`
- `BACKEND_API_SECRET`
- `FRONTEND_ORIGIN` (Vercel canlı adresi)
- `AI_ENABLED` *(opsiyonel, `false` yapılırsa tüm AI çağrıları kapanır)*
