import getDb from "@/lib/db";
import { coz, sifrele } from "./sifre";

// Önemli Postalar ayarları (settings tablosu). Gizli değerler şifreli tutulur ve
// tarayıcıya hiçbir zaman geri gönderilmez.

const K = {
  talimat: "posta_talimat",
  telegram: "posta_telegram",
  msClientId: "posta_ms_client_id",
  msSecret: "posta_ms_client_secret",
  portal: "posta_portal_url",
  yzSinir: "posta_yz_gunluk_sinir",
  yzTokenSinir: "posta_yz_token_sinir",
  yzKullanim: "posta_yz_kullanim",
  sonTur: "posta_son_tur",
} as const;

export const VARSAYILAN_PORTAL = "https://portal.ozciftcipetrol.com";

export function oku(key: string): string {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? "";
}

export function yaz(key: string, value: string) {
  getDb().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(key, value);
}

function json<T>(key: string, varsayilan: T): T {
  try {
    const v = oku(key);
    return v ? ({ ...varsayilan, ...JSON.parse(v) } as T) : varsayilan;
  } catch {
    return varsayilan;
  }
}

export type TelegramAyar = { acik: boolean; chatId: string };
export type SonTur = { at: number; sure: number; hata: string | null };

export function talimat(): string {
  return oku(K.talimat);
}
// Not her postada yapay zekâya gittiği için kısa tutulur.
export const TALIMAT_SINIRI = 2000;
export function talimatKaydet(v: unknown) {
  yaz(K.talimat, String(v ?? "").slice(0, TALIMAT_SINIRI));
}

export function telegramAyar(): TelegramAyar {
  return json<TelegramAyar>(K.telegram, { acik: false, chatId: "" });
}
export function telegramKaydet(v: { acik?: unknown; chatId?: unknown }) {
  const eski = telegramAyar();
  const yeni: TelegramAyar = {
    acik: typeof v.acik === "boolean" ? v.acik : eski.acik,
    chatId: typeof v.chatId === "string" ? v.chatId.trim().slice(0, 40) : eski.chatId,
  };
  if (yeni.acik && !yeni.chatId) throw new Error("Önce bildirimin gideceği Telegram hesabını seçin.");
  yaz(K.telegram, JSON.stringify(yeni));
}

export function portalAdresi(): string {
  return (oku(K.portal) || VARSAYILAN_PORTAL).replace(/\/+$/, "");
}

export function microsoftAyar() {
  const secret = oku(K.msSecret);
  return { clientId: oku(K.msClientId), secretVar: Boolean(secret), portal: portalAdresi() };
}
export function microsoftGizli(): { clientId: string; secret: string } {
  const s = oku(K.msSecret);
  return { clientId: oku(K.msClientId).trim(), secret: s ? coz(s) : "" };
}
export function microsoftKaydet(v: { clientId?: unknown; secret?: unknown; portal?: unknown }) {
  if (typeof v.clientId === "string") {
    const id = v.clientId.trim();
    if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error("Uygulama (istemci) kimliği 8-4-4-4-12 biçiminde olmalı.");
    }
    yaz(K.msClientId, id);
  }
  if (typeof v.secret === "string" && v.secret.trim()) yaz(K.msSecret, sifrele(v.secret.trim()));
  if (typeof v.portal === "string" && v.portal.trim()) {
    let u: URL;
    try {
      u = new URL(v.portal.trim());
    } catch {
      throw new Error("Portal adresi geçersiz.");
    }
    if (u.protocol !== "https:") throw new Error("Portal adresi https:// ile başlamalı.");
    yaz(K.portal, u.origin);
  }
}

// ——— Yapay zekâ bütçesi: günlük posta sayısı ve günlük token sınırı ———
export const VARSAYILAN_POSTA_SINIRI = 300;
export const VARSAYILAN_TOKEN_SINIRI = 300_000;

function sayi(key: string, varsayilan: number, enCok: number) {
  const n = Number(oku(key));
  return Number.isFinite(n) && n > 0 ? Math.min(n, enCok) : varsayilan;
}

export function yzSinirlari(): { posta: number; token: number } {
  return { posta: sayi(K.yzSinir, VARSAYILAN_POSTA_SINIRI, 5000), token: sayi(K.yzTokenSinir, VARSAYILAN_TOKEN_SINIRI, 10_000_000) };
}

export function yzSinirKaydet(v: { posta?: unknown; token?: unknown }) {
  if (v.posta !== undefined) {
    const n = Math.round(Number(v.posta));
    if (!Number.isFinite(n) || n < 10 || n > 5000) throw new Error("Günlük posta sınırı 10 ile 5000 arasında olmalı.");
    yaz(K.yzSinir, String(n));
  }
  if (v.token !== undefined) {
    const n = Math.round(Number(v.token));
    if (!Number.isFinite(n) || n < 10_000 || n > 10_000_000) throw new Error("Günlük token sınırı 10.000 ile 10.000.000 arasında olmalı.");
    yaz(K.yzTokenSinir, String(n));
  }
}

function gun(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Kullanim = Record<string, { posta: number; token: number }>;

function kullanimOku(): Kullanim {
  try {
    const v = JSON.parse(oku(K.yzKullanim) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function yzBugun(): { posta: number; token: number } {
  return kullanimOku()[gun()] ?? { posta: 0, token: 0 };
}

// Son 30 günün toplamı (ayarlar sayfasında gösterilir).
export function yzKullanimOzeti() {
  const k = kullanimOku();
  const sinir = gun(new Date(Date.now() - 29 * 864e5));
  let posta = 0;
  let token = 0;
  for (const [g, v] of Object.entries(k)) {
    if (g < sinir) continue;
    posta += v.posta;
    token += v.token;
  }
  return { bugun: yzBugun(), son30: { posta, token }, sinir: yzSinirlari() };
}

export function yzKullanimEkle(token: number) {
  const k = kullanimOku();
  const g = gun();
  k[g] = { posta: (k[g]?.posta ?? 0) + 1, token: (k[g]?.token ?? 0) + Math.max(0, token) };
  // 40 günden eskiler silinir.
  const sinir = gun(new Date(Date.now() - 40 * 864e5));
  for (const x of Object.keys(k)) if (x < sinir) delete k[x];
  yaz(K.yzKullanim, JSON.stringify(k));
}

// Bugünkü sınır doldu mu? Doluysa nedeni döner.
export function yzSinirDoldu(): string | null {
  const b = yzBugun();
  const s = yzSinirlari();
  if (b.posta >= s.posta) return `Günlük yapay zekâ posta sınırı (${s.posta}) doldu`;
  if (b.token >= s.token) return `Günlük yapay zekâ token sınırı (${s.token.toLocaleString("tr-TR")}) doldu`;
  return null;
}

export function sonTur(): SonTur | null {
  try {
    return JSON.parse(oku(K.sonTur) || "null");
  } catch {
    return null;
  }
}
export function sonTurKaydet(t: SonTur) {
  yaz(K.sonTur, JSON.stringify(t));
}
