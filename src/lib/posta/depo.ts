import getDb from "@/lib/db";
import { sifrele } from "./sifre";
import { dene, type EkBilgi, type HesapSatir } from "./imap";
import type { Kural, KuralEtki, KuralTur } from "./siniflandir";

// Önemli Postalar kayıtları: hesaplar, kurallar, postalar.

export const RENKLER = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d"];

// Hazır sunucu ayarları. Hotmail / Outlook.com ayrı: Microsoft ile bağlanır.
export const HAZIR_SUNUCULAR: { kod: string; ad: string; host: string; port: number; not?: string }[] = [
  { kod: "gmail", ad: "Gmail", host: "imap.gmail.com", port: 993, not: "Google hesabında iki adımlı doğrulama açık olmalı; şifre yerine Google'dan alınan 16 harflik “uygulama şifresi” girilir." },
  { kod: "hostinger", ad: "Hostinger", host: "imap.hostinger.com", port: 993 },
  { kod: "yandex", ad: "Yandex", host: "imap.yandex.com.tr", port: 993, not: "Yandex'te de uygulama şifresi gerekir." },
  { kod: "diger", ad: "Diğer (sunucu adını girin)", host: "", port: 993, not: "Sunucu adı patronun Outlook'unda: Dosya → Hesap Ayarları → hesap → Değiştir → Gelen posta sunucusu." },
];

export type Hesap = Omit<HesapSatir, "gizli" | "kullanici" | "uidvalidity" | "son_uid"> & { kullanici: string; sifreVar: boolean };

export function hesapSatirlari(sadeceEtkin = false): HesapSatir[] {
  return getDb()
    .prepare(`SELECT * FROM posta_hesaplar ${sadeceEtkin ? "WHERE etkin = 1" : ""} ORDER BY id`)
    .all() as HesapSatir[];
}

export function hesapSatiri(id: number): HesapSatir | undefined {
  return getDb().prepare("SELECT * FROM posta_hesaplar WHERE id = ?").get(id) as HesapSatir | undefined;
}

export function hesaplar(): Hesap[] {
  return hesapSatirlari().map((h) => {
    const { gizli, uidvalidity: _u, son_uid: _s, ...rest } = h;
    void _u;
    void _s;
    return { ...rest, renk: h.renk || RENKLER[(h.id - 1) % RENKLER.length], sifreVar: Boolean(gizli) };
  });
}

function epostaKontrol(adres: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adres)) throw new Error("E-posta adresi geçersiz.");
}

function hostKontrol(host: string) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) throw new Error("Sunucu adı geçersiz (ör. imap.alanadi.com).");
}

// IMAP hesabı ekler ya da günceller. Kaydetmeden önce bağlantı denenir.
export async function imapHesapKaydet(v: {
  id?: unknown;
  ad?: unknown;
  adres?: unknown;
  host?: unknown;
  port?: unknown;
  kullanici?: unknown;
  sifre?: unknown;
}): Promise<{ id: number; posta: number }> {
  const db = getDb();
  const id = Number(v.id) || null;
  const eski = id ? hesapSatiri(id) : undefined;
  if (id && (!eski || eski.tur !== "imap")) throw new Error("Hesap bulunamadı.");

  const adres = String(v.adres ?? eski?.adres ?? "").trim().toLowerCase();
  epostaKontrol(adres);
  const host = String(v.host ?? eski?.host ?? "").trim().toLowerCase();
  hostKontrol(host);
  const port = Number(v.port ?? eski?.port ?? 993);
  if (![993, 143].includes(port)) throw new Error("Port 993 (SSL) ya da 143 olmalı.");
  const kullanici = String(v.kullanici ?? "").trim() || eski?.kullanici || adres;
  let sifre = typeof v.sifre === "string" ? v.sifre : "";
  if (host === "imap.gmail.com") sifre = sifre.replace(/\s+/g, "");
  if (!sifre && !eski) throw new Error("Şifreyi girin.");
  const gizli = sifre ? sifrele(sifre) : eski!.gizli;
  const ad = String(v.ad ?? eski?.ad ?? "").trim().slice(0, 60) || adres;

  const posta = await dene({ id: id ?? 0, tur: "imap", host, port, kullanici, gizli });

  if (eski) {
    // Sunucu / kullanıcı değiştiyse kutu baştan okunur.
    const kutuDegisti = eski.host !== host || eski.kullanici !== kullanici;
    db.prepare(
      `UPDATE posta_hesaplar SET ad = ?, adres = ?, host = ?, port = ?, kullanici = ?, gizli = ?, son_hata = NULL
       ${kutuDegisti ? ", uidvalidity = NULL, son_uid = NULL" : ""} WHERE id = ?`
    ).run(ad, adres, host, port, kullanici, gizli, eski.id);
    return { id: eski.id, posta };
  }
  if (db.prepare("SELECT 1 FROM posta_hesaplar WHERE adres = ?").get(adres)) throw new Error("Bu adres zaten ekli.");
  const r = db
    .prepare("INSERT INTO posta_hesaplar (ad, adres, tur, host, port, kullanici, gizli, created_at) VALUES (?, ?, 'imap', ?, ?, ?, ?, ?)")
    .run(ad, adres, host, port, kullanici, gizli, Date.now());
  return { id: Number(r.lastInsertRowid), posta };
}

export function hesapGuncelle(v: { id?: unknown; ad?: unknown; etkin?: unknown; renk?: unknown }) {
  const h = hesapSatiri(Number(v.id));
  if (!h) throw new Error("Hesap bulunamadı.");
  const ad = typeof v.ad === "string" && v.ad.trim() ? v.ad.trim().slice(0, 60) : h.ad;
  const etkin = typeof v.etkin === "boolean" ? (v.etkin ? 1 : 0) : h.etkin;
  const renk = typeof v.renk === "string" && /^#[0-9a-f]{6}$/i.test(v.renk) ? v.renk : h.renk;
  getDb().prepare("UPDATE posta_hesaplar SET ad = ?, etkin = ?, renk = ? WHERE id = ?").run(ad, etkin, renk, h.id);
}

// Hesabı ve portaldaki postalarını siler (posta kutusunun kendisine dokunulmaz).
export function hesapSil(id: number) {
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM posta_mesajlar WHERE hesap_id = ?").run(id);
    db.prepare("DELETE FROM posta_hesaplar WHERE id = ?").run(id);
  })();
}

// ——— Kurallar ———

export function kurallar(): Kural[] {
  return getDb().prepare("SELECT id, tur, deger, etki FROM posta_kurallar ORDER BY tur, etki, deger").all() as Kural[];
}

export function kuralEkle(v: { tur?: unknown; deger?: unknown; etki?: unknown }): number {
  const tur = String(v.tur) as KuralTur;
  const etki = String(v.etki) as KuralEtki;
  if (!["gonderen", "kelime"].includes(tur)) throw new Error("Kural türü geçersiz.");
  if (!["acil", "onemli", "yoksay"].includes(etki)) throw new Error("Kural etkisi geçersiz.");
  const deger = String(v.deger ?? "").trim().slice(0, 120);
  if (deger.length < 2) throw new Error(tur === "gonderen" ? "Gönderen adresini, alan adını ya da adını yazın." : "En az 2 harflik bir kelime yazın.");
  const db = getDb();
  const ayni = db.prepare("SELECT id FROM posta_kurallar WHERE tur = ? AND lower(deger) = lower(?)").get(tur, deger) as { id: number } | undefined;
  if (ayni) {
    db.prepare("UPDATE posta_kurallar SET etki = ?, deger = ? WHERE id = ?").run(etki, deger, ayni.id);
    return ayni.id;
  }
  if ((db.prepare("SELECT COUNT(*) n FROM posta_kurallar").get() as { n: number }).n >= 500) throw new Error("En çok 500 kural eklenebilir.");
  return Number(db.prepare("INSERT INTO posta_kurallar (tur, deger, etki, created_at) VALUES (?, ?, ?, ?)").run(tur, deger, etki, Date.now()).lastInsertRowid);
}

export function kuralSil(id: number) {
  getDb().prepare("DELETE FROM posta_kurallar WHERE id = ?").run(id);
}

// ——— Postalar ———

export type MesajSatir = {
  id: number;
  hesap_id: number;
  uidvalidity: string;
  uid: number;
  message_id: string | null;
  tarih: number;
  gonderen_ad: string;
  gonderen_adres: string;
  alici: string;
  konu: string;
  metin: string;
  ekler: string;
  onem: number;
  kaynak: string;
  neden: string;
  ozet: string;
  yapilacak: string;
  yz_durum: string;
  yz_deneme: number;
  toplu: number;
  durum: string;
  bildirildi: number;
  created_at: number;
};

export type Mesaj = Omit<MesajSatir, "metin" | "ekler" | "uidvalidity" | "uid" | "message_id" | "yz_deneme" | "toplu"> & { ekler: EkBilgi[] };
export type MesajDetay = Mesaj & { metin: string };

export const DURUMLAR = ["yeni", "goruldu", "yapilacak", "tamam", "onemsiz"] as const;
export type MesajDurum = (typeof DURUMLAR)[number];

function ekleriOku(s: string): EkBilgi[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function disari(r: MesajSatir): Mesaj {
  const { metin: _m, ekler, uidvalidity: _u, uid: _i, message_id: _id, yz_deneme: _d, toplu: _t, ...rest } = r;
  void _t;
  void _m;
  void _u;
  void _i;
  void _id;
  void _d;
  return { ...rest, ekler: ekleriOku(ekler) };
}

export type Liste = "onemli" | "diger";

// "onemli": önemi 2-3 olan ve patronun "önemli değil" demediği postalar.
// "diger": önemsiz/düşük sayılanlar, patronun "önemli değil" dediği ve henüz değerlendirilmeyenler.
export function mesajlar(liste: Liste, sinir = 300): Mesaj[] {
  const kosul =
    liste === "onemli" ? "onem >= 2 AND durum != 'onemsiz'" : "(onem < 2 OR durum = 'onemsiz')";
  const rows = getDb()
    .prepare(`SELECT * FROM posta_mesajlar WHERE ${kosul} ORDER BY tarih DESC LIMIT ?`)
    .all(sinir) as MesajSatir[];
  return rows.map(disari);
}

export function mesajDetay(id: number): MesajDetay | null {
  const r = getDb().prepare("SELECT * FROM posta_mesajlar WHERE id = ?").get(id) as MesajSatir | undefined;
  return r ? { ...disari(r), metin: r.metin } : null;
}

export function mesajSatiri(id: number): MesajSatir | undefined {
  return getDb().prepare("SELECT * FROM posta_mesajlar WHERE id = ?").get(id) as MesajSatir | undefined;
}

export function sayilar() {
  return getDb()
    .prepare(
      `SELECT
         SUM(CASE WHEN onem >= 2 AND durum = 'yeni' THEN 1 ELSE 0 END) AS yeni,
         SUM(CASE WHEN onem = 3 AND durum IN ('yeni','goruldu','yapilacak') THEN 1 ELSE 0 END) AS acil,
         SUM(CASE WHEN onem >= 2 AND durum = 'yapilacak' THEN 1 ELSE 0 END) AS yapilacak,
         SUM(CASE WHEN yz_durum = 'bekliyor' THEN 1 ELSE 0 END) AS bekleyen
       FROM posta_mesajlar`
    )
    .get() as { yeni: number | null; acil: number | null; yapilacak: number | null; bekleyen: number | null };
}

export function durumDegistir(id: number, durum: unknown) {
  if (!DURUMLAR.includes(durum as MesajDurum)) throw new Error("Durum geçersiz.");
  const r = getDb().prepare("UPDATE posta_mesajlar SET durum = ? WHERE id = ?").run(durum as string, id);
  if (r.changes === 0) throw new Error("Posta bulunamadı.");
}

// Patron "önemli" dedi: listede önemli olarak görünür.
export function onemliSay(id: number) {
  const r = getDb()
    .prepare(
      "UPDATE posta_mesajlar SET onem = MAX(onem, 2), durum = 'yeni', kaynak = 'elle', neden = CASE WHEN onem < 2 THEN 'Elle önemli sayıldı' ELSE neden END WHERE id = ?"
    )
    .run(id);
  if (r.changes === 0) throw new Error("Posta bulunamadı.");
}

// Postayı yalnız portaldan siler; posta kutusundaki asıl postaya dokunulmaz.
export function mesajSil(id: number) {
  getDb().prepare("DELETE FROM posta_mesajlar WHERE id = ?").run(id);
}

// Önemsiz sayılan postalar 14 gün, önemliler 1 yıl tutulur.
export function eskileriTemizle(simdi = Date.now()) {
  const db = getDb();
  db.prepare("DELETE FROM posta_mesajlar WHERE (onem < 2 OR durum = 'onemsiz') AND tarih < ? AND yz_durum != 'bekliyor'").run(simdi - 14 * 864e5);
  db.prepare("DELETE FROM posta_mesajlar WHERE tarih < ?").run(simdi - 365 * 864e5);
}
