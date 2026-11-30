import path from "node:path";
import getDb from "@/lib/db";
import { DATA_DIR, dosyaOku, dosyaSakla, dosyaSil } from "@/lib/dosya-depo";
import {
  ISLER_AD,
  SINIFLAR,
  VARSAYILAN_ARALIKLAR,
  aracAraliklari,
  bakimDurumYazi,
  bakimPlani,
  gunFarki,
  isBakimIsi,
  isSinif,
  kmDurumu,
  kmYaz,
  temizAralik,
  type AracAraliklari,
  type AralikTablosu,
  type KmDurum,
  type PlanSatir,
  type Sinif,
} from "@/lib/bakim-turleri";

// Şirket Araçları: bakım/değişim kayıtları, elle girilen km okumaları ve bunlardan
// "sonraki değişim" tahmini. Araçlar, belgelerdeki tur = 'arac' kayıtlarıdır.
// Bu dosya belgeler.ts'yi içe aktarmaz (belgeler.ts hatırlatma için bunu kullanır).

export type KmKayit = { id: number; varlik_id: number; tarih: string; km: number; notlar: string };
export type BakimDosya = { id: number; bakim_id: number; ad: string; tip: string; boyut: number };
export type Bakim = {
  id: number;
  varlik_id: number;
  tarih: string;
  km: number | null;
  isler: string[];
  diger: string;
  tutar: number | null;
  yer: string;
  notlar: string;
  dosyalar: BakimDosya[];
};

export type AracVeri = {
  varlik_id: number;
  sinif: Sinif;
  aylik_km: number | null;
  bakim_ayar: AracAraliklari;
  kmler: KmKayit[];
  bakimlar: Bakim[];
  km: KmDurum;
  plan: PlanSatir[];
  yillikTutar: number; // son 365 gün bakım toplamı
};

const ROOT = path.join(DATA_DIR, "arac-bakim");
const AYAR_KEY = "arac_bakim_araliklari";

const isIso = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const json = <T>(s: string | null | undefined, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

export function todayIso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// --- Aralık tablosu (sınıf bazında, yönetici değiştirebilir) ---------------------

export function getAralikTablosu(): AralikTablosu {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(AYAR_KEY) as { value: string } | undefined;
  const kayitli = json<Partial<Record<Sinif, Record<string, unknown>>>>(row?.value, {});
  const out = {} as AralikTablosu;
  for (const s of SINIFLAR) {
    out[s] = {};
    for (const kod of Object.keys(ISLER_AD)) {
      const k = kayitli[s];
      // Kayıtta varsa (null = takip edilmez) o, yoksa varsayılan.
      out[s][kod] = k && kod in k ? temizAralik(k[kod]) : (VARSAYILAN_ARALIKLAR[s][kod] ?? null);
    }
  }
  return out;
}

export function saveAralikTablosu(input: unknown): void {
  if (!input || typeof input !== "object") throw new Error("Aralık tablosu okunamadı.");
  const src = input as Record<string, Record<string, unknown>>;
  const out: Record<string, Record<string, unknown>> = {};
  for (const s of SINIFLAR) {
    out[s] = {};
    for (const kod of Object.keys(ISLER_AD)) out[s][kod] = temizAralik(src[s]?.[kod]);
  }
  getDb().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(AYAR_KEY, JSON.stringify(out));
}

export function resetAralikTablosu(): void {
  getDb().prepare("DELETE FROM settings WHERE key = ?").run(AYAR_KEY);
}

// --- Okuma ---------------------------------------------------------------------

type AracSatir = { id: number; ad: string; aktif: number; sinif: string; aylik_km: number | null; bakim_ayar: string };

function araclar(): AracSatir[] {
  return getDb().prepare("SELECT id, ad, aktif, sinif, aylik_km, bakim_ayar FROM belge_varliklar WHERE tur = 'arac'").all() as AracSatir[];
}

function temizAracAyar(v: unknown): AracAraliklari {
  const out: AracAraliklari = {};
  if (!v || typeof v !== "object") return out;
  for (const [kod, a] of Object.entries(v as Record<string, unknown>)) {
    if (!isBakimIsi(kod)) continue;
    if (a && typeof a === "object" && (a as { kapali?: unknown }).kapali === true) out[kod] = { kapali: true };
    else {
      const t = temizAralik(a);
      if (t) out[kod] = t;
    }
  }
  return out;
}

export function listAracVerileri(bugun = todayIso()): AracVeri[] {
  const db = getDb();
  const tablo = getAralikTablosu();
  const kmler = db.prepare("SELECT id, varlik_id, tarih, km, notlar FROM arac_km ORDER BY tarih DESC, km DESC, id DESC").all() as KmKayit[];
  const dosyalar = db.prepare("SELECT id, bakim_id, ad, tip, boyut FROM arac_bakim_dosyalar ORDER BY id").all() as BakimDosya[];
  const bakimlar = (
    db.prepare("SELECT id, varlik_id, tarih, km, isler, diger, tutar, yer, notlar FROM arac_bakim ORDER BY tarih DESC, km DESC, id DESC").all() as (Omit<
      Bakim,
      "isler" | "dosyalar"
    > & { isler: string })[]
  ).map((b) => ({ ...b, isler: json<string[]>(b.isler, []).filter(isBakimIsi), dosyalar: dosyalar.filter((d) => d.bakim_id === b.id) }));

  return araclar().map((a) => {
    const sinif: Sinif = isSinif(a.sinif) ? a.sinif : "binek";
    const ayar = temizAracAyar(json(a.bakim_ayar, {}));
    const kendiKm = kmler.filter((k) => k.varlik_id === a.id);
    const kendiBakim = bakimlar.filter((b) => b.varlik_id === a.id);
    const okumalar = [
      ...kendiKm.map((k) => ({ tarih: k.tarih, km: k.km })),
      ...kendiBakim.filter((b) => b.km).map((b) => ({ tarih: b.tarih, km: b.km as number })),
    ];
    const km = kmDurumu(okumalar, a.aylik_km, bugun);
    const plan = bakimPlani(aracAraliklari(sinif, tablo, ayar), kendiBakim, km, sinif, bugun);
    const yilOnce = new Date(Date.parse(`${bugun}T00:00:00Z`) - 365 * 86400000).toISOString().slice(0, 10);
    const yillikTutar = kendiBakim.filter((b) => b.tarih > yilOnce).reduce((t, b) => t + (b.tutar ?? 0), 0);
    return { varlik_id: a.id, sinif, aylik_km: a.aylik_km, bakim_ayar: ayar, kmler: kendiKm, bakimlar: kendiBakim, km, plan, yillikTutar };
  });
}

// --- Yazma ---------------------------------------------------------------------

function aracVar(id: number): AracSatir {
  const a = getDb().prepare("SELECT id, ad, aktif, sinif, aylik_km, bakim_ayar FROM belge_varliklar WHERE id = ? AND tur = 'arac'").get(id) as
    | AracSatir
    | undefined;
  if (!a) throw new Error("Araç bulunamadı.");
  return a;
}

export function saveAracAyar(input: Record<string, unknown>): void {
  const id = Number(input.id) || 0;
  aracVar(id);
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (input.sinif !== undefined) {
    if (!isSinif(input.sinif)) throw new Error("Araç sınıfını seçin.");
    sets.push("sinif = ?");
    vals.push(input.sinif);
  }
  if (input.aylik_km !== undefined) {
    const n = Math.round(Number(input.aylik_km));
    sets.push("aylik_km = ?");
    vals.push(input.aylik_km === null || input.aylik_km === "" || !(n > 0) ? null : Math.min(n, 100000));
  }
  if (input.bakim_ayar !== undefined) {
    sets.push("bakim_ayar = ?");
    vals.push(JSON.stringify(temizAracAyar(input.bakim_ayar)));
  }
  if (sets.length) getDb().prepare(`UPDATE belge_varliklar SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
}

function kmSayisi(v: unknown, zorunlu: boolean): number | null {
  if ((v === null || v === undefined || v === "") && !zorunlu) return null;
  const n = Math.round(Number(String(v).replace(/[.\s]/g, "").replace(",", ".")));
  if (!Number.isFinite(n) || n <= 0 || n > 5_000_000) throw new Error("Geçerli bir kilometre girin.");
  return n;
}

// Km geri gitmesin: daha eski tarihte daha yüksek, ya da daha yeni tarihte daha düşük okuma varsa reddedilir.
function kmTutarli(varlikId: number, tarih: string, km: number, haric: { km?: number; bakim?: number }) {
  const db = getDb();
  const okumalar = [
    ...(db.prepare("SELECT id, tarih, km FROM arac_km WHERE varlik_id = ?").all(varlikId) as { id: number; tarih: string; km: number }[])
      .filter((r) => r.id !== haric.km)
      .map((r) => ({ ...r, kaynak: "km kaydı" })),
    ...(db.prepare("SELECT id, tarih, km FROM arac_bakim WHERE varlik_id = ? AND km IS NOT NULL").all(varlikId) as { id: number; tarih: string; km: number }[])
      .filter((r) => r.id !== haric.bakim)
      .map((r) => ({ ...r, kaynak: "bakım kaydı" })),
  ];
  const tr = (iso: string) => iso.split("-").reverse().join(".");
  const once = okumalar.find((o) => o.tarih < tarih && o.km > km);
  if (once) throw new Error(`${tr(once.tarih)} tarihli ${once.kaynak} ${kmYaz(once.km)}; bu tarihte km daha düşük olamaz. Yanlış kaydı düzeltin ya da silin.`);
  const sonra = okumalar.find((o) => o.tarih > tarih && o.km < km);
  if (sonra) throw new Error(`${tr(sonra.tarih)} tarihli ${sonra.kaynak} ${kmYaz(sonra.km)}; bu tarihte km daha yüksek olamaz. Yanlış kaydı düzeltin ya da silin.`);
}

// "4.500,50" / "4500,50" / "4500.50" / "4.500" → sayı. Hem nokta hem virgül varsa Türkçe biçim;
// yalnız nokta varsa ve 3'erli gruplar hâlindeyse binlik ayırıcıdır, değilse ondalık.
function paraSayisi(v: string): number | null {
  let s = v.replace(/\s|TL/gi, "");
  if (/,\d{3}\.\d{1,2}$/.test(s)) s = s.replace(/,/g, ""); // 4,500.50 (İngilizce yazım)
  else if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n <= 100_000_000 ? Math.round(n * 100) / 100 : null;
}

function tarihKontrol(v: unknown): string {
  if (!isIso(v)) throw new Error("Tarih girin.");
  if (v > todayIso(new Date(Date.now() + 86400000))) throw new Error("İleri tarihli kayıt girilemez.");
  return v;
}

export function saveKm(input: Record<string, unknown>): number {
  const varlikId = Number(input.varlik_id) || 0;
  aracVar(varlikId);
  const tarih = tarihKontrol(input.tarih);
  const km = kmSayisi(input.km, true) as number;
  const id = Number(input.id) || 0;
  kmTutarli(varlikId, tarih, km, { km: id });
  const db = getDb();
  if (id) {
    db.prepare("UPDATE arac_km SET tarih = ?, km = ?, notlar = ? WHERE id = ? AND varlik_id = ?").run(tarih, km, text(input.notlar, 300), id, varlikId);
    return id;
  }
  return Number(
    db.prepare("INSERT INTO arac_km (varlik_id, tarih, km, notlar, created_at) VALUES (?, ?, ?, ?, ?)").run(varlikId, tarih, km, text(input.notlar, 300), Date.now())
      .lastInsertRowid
  );
}

export function deleteKm(id: number): void {
  getDb().prepare("DELETE FROM arac_km WHERE id = ?").run(id);
}

export function saveBakim(input: Record<string, unknown>): number {
  const varlikId = Number(input.varlik_id) || 0;
  aracVar(varlikId);
  const tarih = tarihKontrol(input.tarih);
  const km = kmSayisi(input.km, false);
  const isler = [...new Set((Array.isArray(input.isler) ? input.isler : []).filter(isBakimIsi))];
  const diger = text(input.diger, 300);
  if (isler.length === 0 && !diger) throw new Error("Yapılan işi seçin ya da “Diğer”e yazın.");
  const tutarYazi = String(input.tutar ?? "").trim();
  const tutar = tutarYazi ? paraSayisi(tutarYazi) : null;
  if (tutarYazi && tutar === null) throw new Error("Tutarı sayı olarak girin (ör. 4.500,00).");
  const id = Number(input.id) || 0;
  if (km) kmTutarli(varlikId, tarih, km, { bakim: id });
  const fields = [tarih, km, JSON.stringify(isler), diger, tutar, text(input.yer, 120), text(input.notlar, 2000)];
  const db = getDb();
  if (id) {
    db.prepare("UPDATE arac_bakim SET tarih = ?, km = ?, isler = ?, diger = ?, tutar = ?, yer = ?, notlar = ?, updated_at = ? WHERE id = ? AND varlik_id = ?").run(
      ...fields,
      Date.now(),
      id,
      varlikId
    );
    return id;
  }
  return Number(
    db
      .prepare("INSERT INTO arac_bakim (varlik_id, tarih, km, isler, diger, tutar, yer, notlar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(varlikId, ...fields, Date.now(), Date.now()).lastInsertRowid
  );
}

export function deleteBakim(id: number): void {
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM arac_bakim_dosyalar WHERE bakim_id = ?").run(id);
    db.prepare("DELETE FROM arac_bakim WHERE id = ?").run(id);
  })();
  dosyaSil(path.join(ROOT, String(id)));
}

// --- Bakım dosyaları (fatura, fiş fotoğrafı) --------------------------------------

export async function addBakimDosya(bakimId: number, file: File): Promise<BakimDosya> {
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM arac_bakim WHERE id = ?").get(bakimId)) throw new Error("Bakım kaydı bulunamadı.");
  const f = await dosyaSakla(path.join(ROOT, String(bakimId)), file);
  const id = Number(
    db.prepare("INSERT INTO arac_bakim_dosyalar (bakim_id, ad, yol, tip, boyut, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(bakimId, f.ad, f.yol, f.tip, f.boyut, Date.now())
      .lastInsertRowid
  );
  return { id, bakim_id: bakimId, ad: f.ad, tip: f.tip, boyut: f.boyut };
}

export function readBakimDosya(id: number): { ad: string; tip: string; data: Buffer } | null {
  const row = getDb().prepare("SELECT bakim_id, ad, yol, tip FROM arac_bakim_dosyalar WHERE id = ?").get(id) as
    | { bakim_id: number; ad: string; yol: string; tip: string }
    | undefined;
  if (!row) return null;
  const data = dosyaOku(path.join(ROOT, String(row.bakim_id)), row.yol);
  return data ? { ad: row.ad, tip: row.tip, data } : null;
}

export function deleteBakimDosya(id: number): void {
  const db = getDb();
  const row = db.prepare("SELECT bakim_id, yol FROM arac_bakim_dosyalar WHERE id = ?").get(id) as { bakim_id: number; yol: string } | undefined;
  if (!row) return;
  db.prepare("DELETE FROM arac_bakim_dosyalar WHERE id = ?").run(id);
  dosyaSil(path.join(ROOT, String(row.bakim_id)), row.yol);
}

// --- Hatırlatma ------------------------------------------------------------------

// kmTarihi: son km girişi 30 günden eskiyse o tarih (km rakamları tahmindir).
export type BakimDue = { plaka: string; satir: PlanSatir; anahtar: string; kmTarihi: string | null };

function isoHafta(bugun: string): string {
  const d = new Date(`${bugun}T00:00:00Z`);
  const gun = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - gun + 3);
  const ilk = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const hafta = 1 + Math.round(((d.getTime() - ilk.getTime()) / 86400000 - 3 + ((ilk.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-${String(hafta).padStart(2, "0")}`;
}

// Yaklaşan bakım her döngüde (son bakım değişene kadar) bir kez, geciken bakım haftada bir hatırlatılır.
// Pasif araçlar ve hiç kaydı olmayan işler için hatırlatma yok.
export function dueBakimlar(bugun = todayIso()): BakimDue[] {
  const db = getDb();
  const sent = new Set((db.prepare("SELECT anahtar FROM arac_bakim_hatirlatma").all() as { anahtar: string }[]).map((r) => r.anahtar));
  const aktif = new Map(araclar().map((a) => [a.id, a]));
  const out: BakimDue[] = [];
  for (const v of listAracVerileri(bugun)) {
    const a = aktif.get(v.varlik_id);
    if (!a || !a.aktif) continue;
    for (const s of v.plan) {
      if (s.durum !== "gecti" && s.durum !== "yakin") continue;
      const anahtar = `${v.varlik_id}|${s.kod}|${s.son?.bakimId}|${s.durum === "gecti" ? `gecti|${isoHafta(bugun)}` : "yakin"}`;
      const kmEski = s.kalanKm !== null && v.km.sonTarih && gunFarki(v.km.sonTarih, bugun) > 30 ? v.km.sonTarih : null;
      if (!sent.has(anahtar)) out.push({ plaka: a.ad, satir: s, anahtar, kmTarihi: kmEski });
    }
  }
  return out.sort((x, y) => (x.satir.durum === y.satir.durum ? 0 : x.satir.durum === "gecti" ? -1 : 1) || (x.satir.kalanGun ?? 0) - (y.satir.kalanGun ?? 0));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Telegram bir mesajda en çok 4096 karakter kabul eder; uzun liste birkaç mesaja bölünür.
const MESAJ_SINIRI = 3500;

export function bakimReminderMessages(due: BakimDue[], bugun = todayIso()): string[] {
  const tam = bakimReminderText(due, bugun);
  if (tam.length <= MESAJ_SINIRI) return [tam];
  const out: string[] = [];
  let parca: BakimDue[] = [];
  for (const d of due) {
    const aday = [...parca, d];
    if (parca.length > 0 && bakimReminderText(aday, bugun).length > MESAJ_SINIRI) {
      out.push(bakimReminderText(parca, bugun));
      parca = [d];
    } else parca = aday;
  }
  if (parca.length > 0) out.push(bakimReminderText(parca, bugun));
  return out.map((m, i) => (out.length > 1 ? m.replace("Araç bakım hatırlatması</b>", `Araç bakım hatırlatması</b> (${i + 1}/${out.length})`) : m));
}

export function bakimReminderText(due: BakimDue[], bugun = todayIso()): string {
  const lines = due.map(
    (d) =>
      `${d.satir.durum === "gecti" ? "🔴" : "🟠"} ${esc(d.plaka)} · ${esc(d.satir.ad)} — <b>${esc(bakimDurumYazi(d.satir, bugun))}</b>` +
      (d.kmTarihi ? ` <i>(tahmini km; son km girişi ${d.kmTarihi.split("-").reverse().join(".")})</i>` : "")
  );
  return `🔧 <b>Araç bakım hatırlatması</b>\n${lines.join("\n")}\n\nYapılan bakımı portalda Şirket Araçları bölümünden girin; km bilgisi güncel değilse araç sayfasından güncelleyin.`;
}

export function markBakimSent(due: BakimDue[]): void {
  const mark = getDb().prepare("INSERT OR IGNORE INTO arac_bakim_hatirlatma (anahtar, sent_at) VALUES (?, ?)");
  for (const d of due) mark.run(d.anahtar, Date.now());
}
