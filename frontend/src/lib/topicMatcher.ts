import type { CurriculumDoc } from "@/types/domain";

/** Türkçe karakterleri sadeleştirip küçük harfe çevirir (eşleştirme için). */
export function foldTr(input: string): string {
  return input
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/\u0307/g, "")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/[âä]/g, "a")
    .replace(/[îï]/g, "i")
    .replace(/û/g, "u")
    .replace(/[’'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface Rule {
  /** Eşleşecek müfredat konusunun (sadeleştirilmiş) adında geçen parçalardan biri */
  target: string[];
  /** Kazanım metninde aranan anahtar kelime kökleri */
  kw: string[];
  /** Genel kural (ör. "metin") düşük, özel kural yüksek ağırlık alır */
  weight?: number;
}

const RULES: Record<string, Rule[]> = {
  "Türkçe": [
    { target: ["sozcukte"], kw: ["soz varlig", "sozcuk", "anlamini bilmedigi", "deyim", "atasozu", "es anlam", "zit anlam", "mecaz", "gercek anlam", "dil yapilari"], weight: 1.5 },
    { target: ["cumlede"], kw: ["cumlede", "cumle yorum", "cumleyi"], weight: 1.4 },
    { target: ["fiilimsi"], kw: ["fiilimsi", "eylemsi", "isim-fiil", "isim fiil", "sifat-fiil", "zarf-fiil"], weight: 1.5 },
    { target: ["cati"], kw: ["cati"], weight: 1.5 },
    { target: ["ogeleri"], kw: ["ogeler", "ozne", "yuklem", "nesne", "tumlec"], weight: 1.5 },
    { target: ["fiil"], kw: ["fiil", "kip", "ek fiil", "kisi eki"], weight: 1.0 },
    { target: ["zarf"], kw: ["zarf", "belirtec"], weight: 1.5 },
    { target: ["isimler", "zamir"], kw: ["isim", "sifat", "zamir", "adil", "ad tamlama", "tamlama"], weight: 1.0 },
    { target: ["yapilarina"], kw: ["yapilarina", "turemis", "birlesik sozcuk", "basit sozcuk"], weight: 1.5 },
    { target: ["yazim"], kw: ["yazim", "noktalama", "imla", "buyuk harf"], weight: 1.5 },
    { target: ["anlatim bozuk"], kw: ["anlatim bozuk"], weight: 1.8 },
    { target: ["kok"], kw: ["kok", "yapim eki", "cekim eki", " ekler", "isim-fiil", "isim fiil", "fiil", "isim", "sifat", "zamir"], weight: 1.2 },
    { target: ["ses olay"], kw: ["ses olay", "unlu", "unsuz", "unlu dusmesi", "sert unsuz"], weight: 1.5 },
    { target: ["soz sanat"], kw: ["soz sanat", "benzetme", "kisilestirme", "abartma", "konusturma"], weight: 1.5 },
    { target: ["edat"], kw: ["baglac", "edat", "unlem"], weight: 1.2 },
    { target: ["parca", "paragraf"], kw: ["metin", "metni", "metn", "paragraf", "cikarim", "ana fikir", "baslik", "gorsel", "hikaye", "oyku", "anahtar kelime", "bolum", "unsur", "derin anlam", "cozumleme", "yorumlay", "problem", "tablo", "grafik", "bilgilendirici"], weight: 0.6 },
  ],
  "Matematik": [
    { target: ["dogal say"], kw: ["dogal say", "basamak", "dort islem", "islem onceligi", "carpma", "bolme islemi", "toplama"], weight: 1.2 },
    { target: ["kesir"], kw: ["kesir"], weight: 1.5 },
    { target: ["ondalik"], kw: ["ondalik"], weight: 1.5 },
    { target: ["yuzde"], kw: ["yuzde"], weight: 1.8 },
    { target: ["carpanlar"], kw: ["ebob", "ekok", "carpan", "asal", "bolunebilme", "ortak kat", "ortak bolen", "kat "], weight: 1.5 },
    { target: ["tam say"], kw: ["tam say", "negatif", "mutlak deger"], weight: 1.5 },
    { target: ["rasyonel"], kw: ["rasyonel"], weight: 1.8 },
    { target: ["cebirsel"], kw: ["cebirsel", "ozdeslik", "carpanlara ayir", "bilinmeyen"], weight: 1.5 },
    { target: ["denklem"], kw: ["denklem", "esitsizlik", "esitlik", "dogrusal"], weight: 1.5 },
    { target: ["oran"], kw: ["oran", "orant"], weight: 1.4 },
    { target: ["uslu"], kw: ["uslu", "us "], weight: 1.8 },
    { target: ["karekok", "kareli"], kw: ["karekok", "kareli", "kok icine"], weight: 1.8 },
    { target: ["ucgen", "geometrik"], kw: ["ucgen", "esler", "benzer", "pisagor", "geometrik", "cizim"], weight: 1.4 },
    { target: ["aci", "dogrular", "geometrik"], kw: ["acilar", "acilari", "acisi", "dogru parca", "dogrunun", "dogrular", "paralel", "isin", "cokgen", "dikme", "duzlem", "kesisen"], weight: 1.4 },
    { target: ["cember"], kw: ["cember", "daire"], weight: 1.6 },
    { target: ["alan", "olcme", "uzunluk"], kw: ["alan", "cevre", "uzunluk", "olcme", "zaman", "hacim"], weight: 1.0 },
    { target: ["veri"], kw: ["veri", "grafik", "istatistik", "olasilik", "frekans", "tablo", "sutun"], weight: 1.2 },
    { target: ["cisim"], kw: ["cisim", "prizma", "silindir", "koni", "piramit", "kure"], weight: 1.5 },
    { target: ["kume"], kw: ["kume"], weight: 1.8 },
  ],
  "Fen Bilimleri": [
    { target: ["gunes", "gokyuzu"], kw: ["gunes", "dunya", "gezegen", "gok", "tutulma", "uzay", "yildiz", "ayin", "donme", "dolanma", "evre"], weight: 1.2 },
    { target: ["hucre"], kw: ["hucre", "mitoz", "mayoz", "bolunme"], weight: 1.6 },
    { target: ["canli", "sistem", "vucud"], kw: ["canli", "sistem", "organ", "dolasim", "solunum", "sindirim", "bosaltim", "destek", "hareket sistem"], weight: 1.2 },
    { target: ["kuvvet"], kw: ["kuvvet", "surtunme", "hiz", "surat"], weight: 1.4 },
    { target: ["enerji"], kw: ["enerji", "donusum", "dönüşüm"], weight: 1.3 },
    { target: ["madde", "karisim"], kw: ["madde", "isi", "yogunluk", "karisim", "saf madde", "erime", "donma", "hal degis", "asit", "baz", "periyodik", "kimyasal", "atom"], weight: 1.1 },
    { target: ["isik"], kw: ["isik", "yansima", "kirilma", "mercek", "ayna", "golge"], weight: 1.5 },
    { target: ["ses"], kw: ["ses ", "sesin", "frekans"], weight: 1.4 },
    { target: ["elektrik"], kw: ["elektrik", "devre", "yuk", "iletken", "yalitkan", "direnc", "ampul", "pil"], weight: 1.5 },
    { target: ["mevsim"], kw: ["mevsim", "iklim", "hava olay"], weight: 1.6 },
    { target: ["dna"], kw: ["dna", "gen", "kalitim", "kromozom", "mutasyon", "adaptasyon", "evrim"], weight: 1.6 },
    { target: ["basinc"], kw: ["basinc"], weight: 1.8 },
    { target: ["basit makine"], kw: ["basit makine", "kaldirac", "makara", "egik duzlem", "disli"], weight: 1.8 },
    { target: ["surdurulebilir", "cevre", "insan ve cevre"], kw: ["cevre", "geri donusum", "surdurulebilir", "biyocesit", "ekosistem", "atik", "kirlilik"], weight: 1.2 },
    { target: ["ureme"], kw: ["ureme", "buyume", "gelisme", "tohum", "polen"], weight: 1.6 },
  ],
  "Sosyal Bilgiler": [
    { target: ["birey", "birlikte", "iletisim", "biz ve"], kw: ["birey", "grup", "rol", "hak ", "sorumluluk", "kultur", "birlikte", "iletisim", "deger", "yardimlas", "dayanisma"], weight: 1.1 },
    { target: ["yerler", "yeryuzu", "evimiz", "nufus"], kw: ["yer ", "cevre", "iklim", "harita", "nufus", "kita", "afet", "dunya", "konum", "dogal", "bolge", "yerlesme", "cografi"], weight: 1.1 },
    { target: ["miras", "tarihe", "turk tarih", "kultur ve miras"], kw: ["tarih", "uygarlik", "miras", "devlet", "osmanli", "turk", "anadolu", "islamiyet", "selcuk", "mezopotamya", "kalinti", "tarihi"], weight: 1.2 },
    { target: ["demokrasi", "vatandas", "yonetim"], kw: ["demokrasi", "yonetim", "vatandas", "secim", "karar", "anayasa", "temel hak"], weight: 1.3 },
    { target: ["uretim", "ekonomi"], kw: ["ekonomi", "uretim", "tuketim", "kaynak", "meslek", "tasarruf", "butce", "pazarlama"], weight: 1.3 },
    { target: ["bilim", "teknoloji"], kw: ["bilim", "teknoloji", "bulus", "icat", "patent", "ulasim", "iletisim teknoloji"], weight: 1.3 },
  ],
  "T.C. İnkılap Tarihi": [
    { target: ["kahraman"], kw: ["kahraman", "ataturk", "dogum", "cocukluk", "ogrenim"], weight: 1.2 },
    { target: ["milli uyanis"], kw: ["milli uyanis", "cemiyet", "kongre", "misak", "mondros", "mustafa kemal", "samsun"], weight: 1.3 },
    { target: ["milli bir destan"], kw: ["istiklal", "savas", "sakarya", "kurtulus", "lozan", "mudanya", "inonu", "dumlupinar"], weight: 1.3 },
    { target: ["ataturkculuk"], kw: ["inkilap", "reform", "ataturkculuk", "cagdas", "ilke", "devrim", "harf"], weight: 1.3 },
    { target: ["demokratiklesme", "demokratik"], kw: ["demokrat", "dis politika", "hatay", "cok partili", "ataturk donemi"], weight: 1.3 },
  ],
  "Din Kültürü": [
    { target: ["inanc", "allah", "melek", "kader", "peygamber"], kw: ["allah", "inanc", "melek", "ahiret", "kader", "peygamber", "ilahi kitap", "iman", "evren", "mukemmel duzen"], weight: 1.3 },
    { target: ["namaz", "oruc", "ramazan", "hac", "zekat"], kw: ["namaz", "oruc", "hac", "kurban", "zekat", "sadaka", "ibadet", "ramazan", "cuma"], weight: 1.4 },
    { target: ["adap", "ahlak", "zararli", "din ve hayat"], kw: ["ahlak", "adap", "nezaket", "davranis", "aliskanlik", "bagimlilik", "hosgoru", "din ve hayat"], weight: 1.2 },
    { target: ["muhammed"], kw: ["hz. muhammed", "hz muhammed", "muhammed", "hayat", "ornek", "kuran", "siyer", "mekke", "medine"], weight: 1.2 },
  ],
  "İngilizce": [
    { target: ["hello", "friendship", "appearance", "life", "school"], kw: ["friend", "family", "appearance", "personality", "introduc", "hello", "greeting", "school"], weight: 1.0 },
    { target: ["town", "downtown", "public", "tourism"], kw: ["town", "city", "direction", "place", "building", "travel", "tourism"], weight: 1.0 },
  ],
};

export interface TopicMatch {
  topicId: string;
  standardName: string;
  subjectName: string;
  /** MATCH: müfredattaki bir konuya eşleşti, NEW: eşleşme bulunamadı, kazanım kendi adıyla yeni konu oldu */
  kind: "MATCH" | "NEW";
  score: number;
}

function simpleHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function stems(text: string): string[] {
  return foldTr(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 5)
    .map((w) => w.slice(0, 6));
}

const MIN_SCORE = 4.5;

export function autoMatchTopic(
  rawTopicName: string,
  subjectName: string,
  curriculum: CurriculumDoc | undefined
): TopicMatch {
  const raw = foldTr(rawTopicName);
  const subject = curriculum?.subjects.find(
    (s) => foldTr(s.name) === foldTr(subjectName)
  );

  const scores = new Map<string, number>();
  if (subject) {
    const rules = RULES[subject.name] || [];
    for (const topic of subject.topics) {
      const topicFolded = foldTr(topic.standardName);
      let score = 0;

      // 1) Kural tabanlı anahtar kelime puanı (eşleşen kelimelerin toplamı)
      for (const rule of rules) {
        if (!rule.target.some((t) => topicFolded.includes(t))) continue;
        let hit = 0;
        for (const kw of rule.kw) {
          if (raw.includes(kw)) hit += kw.trim().length;
        }
        score = Math.max(score, hit * (rule.weight ?? 1));
      }

      // 2) Konu adıyla kelime kökü örtüşmesi
      const topicStems = stems(topic.standardName);
      let overlap = 0;
      for (const st of topicStems) if (raw.includes(st)) overlap += st.length;
      score += overlap * 0.8;

      scores.set(topic.topicId, score);
    }

    let bestTopic = subject.topics[0];
    let bestScore = -1;
    for (const topic of subject.topics) {
      const sc = scores.get(topic.topicId) ?? 0;
      if (sc > bestScore) {
        bestScore = sc;
        bestTopic = topic;
      }
    }

    if (bestTopic && bestScore >= MIN_SCORE) {
      return {
        topicId: bestTopic.topicId,
        standardName: bestTopic.standardName,
        subjectName: subject.name,
        kind: "MATCH",
        score: Math.round(bestScore * 10) / 10,
      };
    }
  }

  // Uygun müfredat konusu yok: kazanımı kendi adıyla yeni konu olarak ekle
  const cleanName = rawTopicName.trim().replace(/\s+/g, " ");
  return {
    topicId: `custom_${simpleHash(foldTr(subjectName) + "|" + raw)}`,
    standardName: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
    subjectName: subject?.name ?? subjectName,
    kind: "NEW",
    score: 0,
  };
}
