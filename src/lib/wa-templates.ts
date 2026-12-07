import fs from "fs";
import path from "path";
import getDb from "@/lib/db";
import { cloudCreds, getAppConfig, graph, GRAPH_URL } from "@/lib/wa-cloud";

// Portal mesaj şablonlarını Meta'ya (WhatsApp resmi API) onaya gönderir ve onay durumunu izler.
// Resmi API'de, müşteri son 24 saatte yazmadıysa yalnız Meta'nın onayladığı şablonla mesaj
// başlatılabilir. Portaldaki {isim} gibi değişkenler Meta'da sırasıyla {{1}}, {{2}}… olur.

export const LOGO_PATH = path.join(process.cwd(), "data", "logo-sirket.png");
const EN_BUYUK_LOGO = 5 * 1024 * 1024; // Meta resim başlığı sınırı

export type MetaKategori = "UTILITY" | "MARKETING";

export type SablonSatir = {
  id: number;
  name: string;
  body: string;
  meta_name: string | null;
  meta_id: string | null;
  meta_status: string | null;
  meta_category: string | null;
  meta_reason: string | null;
  meta_body: string | null;
  meta_source: string | null;
  meta_keys: string | null;
  meta_header: number;
  meta_updated_at: string | null;
};

// ——— Saf dönüşümler (test edilebilir) ———

const TR: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };

// Meta şablon adı: yalnız küçük harf, rakam ve alt çizgi.
export function metaAdi(ad: string, id: number): string {
  const s = ad
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşü]/g, (c) => TR[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return s || `sablon_${id}`;
}

const PARA = new Set(["tutar", "vadeli_borc", "toplam_alacak", "tarihli_bakiye", "son_durum", "toplam_risk"]);

export function ornekDeger(anahtar: string): string {
  if (anahtar === "isim") return "Ahmet Yılmaz";
  if (PARA.has(anahtar)) return "1.250,00";
  return "Örnek";
}

// Portal metnini Meta biçimine çevirir ve Meta'nın bilinen kurallarını önceden denetler.
export function metaMetni(govde: string): { text: string; keys: string[] } {
  const keys: string[] = [];
  const text = govde.trim().replace(/\{([^{}]+?)\}/g, (_m, k: string) => {
    keys.push(k.trim());
    return `{{${keys.length}}}`;
  });
  if (!text) throw new Error("Şablon metni boş.");
  if (text.length > 1024) throw new Error("Meta şablon metni en çok 1024 karakter olabilir.");
  if (/^\{\{\d+\}\}/.test(text)) throw new Error("Meta, metnin değişkenle başlamasına izin vermiyor. Başına bir kelime ekleyin (ör. “Sayın {isim}”).");
  if (/\{\{\d+\}\}$/.test(text)) throw new Error("Meta, metnin değişkenle bitmesine izin vermiyor. Sonuna bir kelime ya da nokta ekleyin.");
  if (/\}\}\s*\{\{/.test(text)) throw new Error("İki değişken arka arkaya gelemez; aralarına bir kelime yazın.");
  return { text, keys };
}

// Basit tahmin: kampanya/indirim/zam duyurusu pazarlama, borç ve hesap bildirimi hizmet.
export function onerilenKategori(ad: string, govde: string): MetaKategori {
  return /indirim|kampanya|fırsat|firsat|zam|avantaj|teklif/i.test(`${ad} ${govde}`) ? "MARKETING" : "UTILITY";
}

// Logo dosyası .png adıyla saklanıyor ama JPG/WEBP de yüklenebiliyor; gerçek türe bakılır.
export function resimTuru(buf: Buffer): "image/png" | "image/jpeg" | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  return null;
}

// ——— Meta işlemleri ———

// Logo, şablon onayında örnek resim olarak Meta'ya yüklenir (Resumable Upload API).
async function logoYukle(token: string): Promise<string> {
  if (!fs.existsSync(LOGO_PATH)) throw new Error("Sunucuda şirket logosu yok. Ayarlar'dan logo yükleyin ya da logosuz gönderin.");
  const buf = fs.readFileSync(LOGO_PATH);
  if (buf.length > EN_BUYUK_LOGO) throw new Error("Logo 5 MB'tan büyük; Meta kabul etmiyor.");
  const tur = resimTuru(buf);
  if (!tur) throw new Error("Logo PNG ya da JPG olmalı (Meta WEBP kabul etmiyor). Ayarlar'dan PNG/JPG logo yükleyin ya da logosuz gönderin.");
  const { appId } = getAppConfig();
  const oturum = await graph<{ id: string }>("POST", `${appId}/uploads`, {
    token,
    query: { file_name: tur === "image/png" ? "logo.png" : "logo.jpg", file_length: String(buf.length), file_type: tur },
  });
  const res = await fetch(`${GRAPH_URL}/${oturum.id}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${token}`, file_offset: "0" },
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(30000),
  });
  const data = (await res.json()) as { h?: string; error?: { message?: string } };
  if (!res.ok || !data.h) throw new Error(`Logo Meta'ya yüklenemedi: ${data.error?.message ?? res.status}`);
  return data.h;
}

function satir(id: number): SablonSatir {
  const s = getDb().prepare("SELECT * FROM templates WHERE id = ?").get(id) as SablonSatir | undefined;
  if (!s) throw new Error("Şablon bulunamadı.");
  return s;
}

export function sablonlar(): SablonSatir[] {
  return getDb().prepare("SELECT * FROM templates ORDER BY created_at DESC").all() as SablonSatir[];
}

// Şablonu Meta'ya onaya gönderir. Daha önce gönderildiyse aynı şablon düzenlenir
// (Meta onaylı şablonun kategorisini değiştirmeye izin vermez; ad da sabit kalır).
export async function onayaGonder(id: number, kategori: MetaKategori, logolu: boolean): Promise<SablonSatir> {
  const s = satir(id);
  const { token, wabaId } = cloudCreds();
  const { text, keys } = metaMetni(s.body);

  const components: Record<string, unknown>[] = [];
  if (logolu) {
    components.push({ type: "HEADER", format: "IMAGE", example: { header_handle: [await logoYukle(token)] } });
  }
  components.push({
    type: "BODY",
    text,
    ...(keys.length ? { example: { body_text: [keys.map(ornekDeger)] } } : {}),
  });

  let metaId = s.meta_id;
  let status = "PENDING";
  let category: string = kategori;
  const metaName = s.meta_name || metaAdi(s.name, s.id);
  if (metaId) {
    await graph("POST", metaId, { token, body: { components } });
    category = s.meta_category || kategori;
  } else {
    const r = await graph<{ id: string; status?: string; category?: string }>("POST", `${wabaId}/message_templates`, {
      token,
      body: { name: metaName, language: "tr", category: kategori, components },
    });
    metaId = r.id;
    status = r.status || status;
    category = r.category || kategori;
  }

  getDb()
    .prepare(
      `UPDATE templates SET meta_name = ?, meta_id = ?, meta_status = ?, meta_category = ?, meta_reason = NULL,
         meta_body = ?, meta_source = ?, meta_keys = ?, meta_header = ?, meta_updated_at = datetime('now','localtime')
       WHERE id = ?`
    )
    .run(metaName, metaId, status, category, text, s.body, JSON.stringify(keys), logolu ? 1 : 0, id);
  return satir(id);
}

// Meta'daki güncel onay durumlarını çeker.
export async function durumlariYenile(): Promise<SablonSatir[]> {
  const { token, wabaId } = cloudCreds();
  const r = await graph<{ data?: { id: string; name: string; language?: string; status?: string; category?: string; rejected_reason?: string }[] }>(
    "GET",
    `${wabaId}/message_templates`,
    { token, query: { fields: "id,name,language,status,category,rejected_reason", limit: "200" } }
  );
  const db = getDb();
  const guncelle = db.prepare(
    `UPDATE templates SET meta_status = ?, meta_category = ?, meta_reason = ?, meta_updated_at = datetime('now','localtime')
     WHERE meta_id = ?`
  );
  db.transaction(() => {
    for (const t of r.data ?? []) {
      const neden = t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null;
      guncelle.run(t.status ?? null, t.category ?? null, neden, t.id);
    }
  })();
  return sablonlar();
}
