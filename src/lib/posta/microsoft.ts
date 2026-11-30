import crypto from "node:crypto";
import getDb from "@/lib/db";
import { microsoftGizli, oku, portalAdresi, yaz } from "./ayar";
import { coz, sifrele } from "./sifre";

// Hotmail / Outlook.com hesapları: Microsoft şifreyle IMAP girişini kapattı; hesap sahibi
// Microsoft'un kendi sayfasında bir kez izin verir, biz yalnız posta OKUMA izni isteriz
// (IMAP.AccessAsUser.All IMAP'in tek izin adıdır; kod yalnız okur, kutu salt-okunur açılır).

const AUTH = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const SCOPE = "offline_access openid email https://outlook.office.com/IMAP.AccessAsUser.All";
const STATE_KEY = "posta_ms_state";

export const MS_IMAP_HOST = "outlook.office365.com";

export function geriDonusAdresi(): string {
  return `${portalAdresi()}/api/posta/microsoft/geri`;
}

// İzin sayfasının adresi. `hesapId` verilirse o hesabın izni yenilenir.
export function izinAdresi(eposta: string, ad: string, hesapId: number | null): string {
  const { clientId, secret } = microsoftGizli();
  if (!clientId || !secret) throw new Error("Önce Ayarlar'da Microsoft uygulama kimliğini ve gizli anahtarını girin.");
  const state = crypto.randomBytes(24).toString("hex");
  yaz(STATE_KEY, JSON.stringify({ state, eposta, ad: ad.slice(0, 60), hesapId, exp: Date.now() + 15 * 60 * 1000 }));
  const q = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: geriDonusAdresi(),
    response_mode: "query",
    scope: SCOPE,
    state,
    prompt: "select_account",
  });
  return `${AUTH}/authorize?${q}`;
}

type TokenYaniti = { access_token?: string; refresh_token?: string; id_token?: string; expires_in?: number; error?: string; error_description?: string };

async function tokenIste(govde: Record<string, string>): Promise<TokenYaniti> {
  const { clientId, secret } = microsoftGizli();
  const res = await fetch(`${AUTH}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, scope: SCOPE, ...govde }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as TokenYaniti;
  if (!res.ok || !body.access_token) {
    const d = body.error_description?.split("\r\n")[0] || body.error || `HTTP ${res.status}`;
    throw new Error(`Microsoft izni alınamadı: ${d}`);
  }
  return body;
}

function idTokenEposta(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    // Yanıt doğrudan Microsoft'un token adresinden (TLS) geldiği için imza ayrıca doğrulanmaz.
    const p = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8")) as { email?: string; preferred_username?: string };
    const e = (p.email || p.preferred_username || "").toLowerCase();
    return e.includes("@") ? e : null;
  } catch {
    return null;
  }
}

// Microsoft'un geri dönüşü: kodu anahtarla değiştirir, hesabı ekler ya da yeniler.
export async function geriDonus(code: string, state: string, istekEposta: string): Promise<{ adres: string; yeni: boolean }> {
  let kayit: { state: string; eposta: string; ad: string; hesapId: number | null; exp: number };
  try {
    kayit = JSON.parse(oku(STATE_KEY) || "null");
  } catch {
    throw new Error("İzin isteği bulunamadı; yeniden deneyin.");
  }
  yaz(STATE_KEY, "");
  if (!kayit || !state || kayit.state.length !== state.length || !crypto.timingSafeEqual(Buffer.from(kayit.state), Buffer.from(state))) {
    throw new Error("İzin isteği eşleşmedi; yeniden deneyin.");
  }
  if (kayit.exp < Date.now()) throw new Error("İzin isteğinin süresi doldu; yeniden deneyin.");
  if (kayit.eposta !== istekEposta) throw new Error("İzni başlatan kişiyle dönen kişi farklı.");

  const t = await tokenIste({ grant_type: "authorization_code", code, redirect_uri: geriDonusAdresi() });
  if (!t.refresh_token) throw new Error("Microsoft yenileme anahtarı vermedi (offline_access izni gerekli).");
  const adres = idTokenEposta(t.id_token);
  if (!adres) throw new Error("Microsoft hesabın e-posta adresini bildirmedi.");

  const db = getDb();
  const gizli = sifrele(t.refresh_token);
  const mevcut = kayit.hesapId
    ? (db.prepare("SELECT id, adres FROM posta_hesaplar WHERE id = ? AND tur = 'microsoft'").get(kayit.hesapId) as { id: number; adres: string } | undefined)
    : (db.prepare("SELECT id, adres FROM posta_hesaplar WHERE adres = ? AND tur = 'microsoft'").get(adres) as { id: number; adres: string } | undefined);
  if (mevcut) {
    if (mevcut.adres !== adres) throw new Error(`Seçilen hesap (${adres}) yenilenmek istenen hesapla (${mevcut.adres}) aynı değil.`);
    db.prepare("UPDATE posta_hesaplar SET gizli = ?, son_hata = NULL WHERE id = ?").run(gizli, mevcut.id);
    erisimOnbellek.delete(mevcut.id);
    return { adres, yeni: false };
  }
  db.prepare(
    `INSERT INTO posta_hesaplar (ad, adres, tur, host, port, kullanici, gizli, created_at)
     VALUES (?, ?, 'microsoft', ?, 993, ?, ?, ?)`
  ).run(kayit.ad || adres, adres, MS_IMAP_HOST, adres, gizli, Date.now());
  return { adres, yeni: true };
}

const erisimOnbellek = new Map<number, { token: string; bitis: number }>();

// IMAP girişi için kısa ömürlü erişim anahtarı. Microsoft yeni yenileme anahtarı verirse saklanır.
export async function erisimAnahtari(hesap: { id: number; gizli: string }): Promise<string> {
  const o = erisimOnbellek.get(hesap.id);
  if (o && o.bitis > Date.now() + 60_000) return o.token;
  const t = await tokenIste({ grant_type: "refresh_token", refresh_token: coz(hesap.gizli) });
  if (t.refresh_token) getDb().prepare("UPDATE posta_hesaplar SET gizli = ? WHERE id = ?").run(sifrele(t.refresh_token), hesap.id);
  erisimOnbellek.set(hesap.id, { token: t.access_token!, bitis: Date.now() + (t.expires_in ?? 3600) * 1000 });
  return t.access_token!;
}
