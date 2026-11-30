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
  yzSayac: "posta_yz_sayac",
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
export function talimatKaydet(v: unknown) {
  yaz(K.talimat, String(v ?? "").slice(0, 4000));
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

export function yzGunlukSinir(): number {
  const n = Number(oku(K.yzSinir));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 5000) : 400;
}
export function yzSinirKaydet(v: unknown) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 10 || n > 5000) throw new Error("Günlük sınır 10 ile 5000 arasında olmalı.");
  yaz(K.yzSinir, String(n));
}

function gun(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function yzSayac(): { gun: string; sayi: number } {
  const s = json<{ gun: string; sayi: number }>(K.yzSayac, { gun: "", sayi: 0 });
  return s.gun === gun() ? s : { gun: gun(), sayi: 0 };
}
export function yzSayacArtir() {
  const s = yzSayac();
  yaz(K.yzSayac, JSON.stringify({ gun: s.gun, sayi: s.sayi + 1 }));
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
