import crypto from "node:crypto";
import getDb from "@/lib/db";

// Önemli Postalar yalnız izinli kişilere açıktır. Kişiyi Cloudflare Access belirler:
// portala Cloudflare üzerinden giren her isteğe Access imzalı bir kimlik (JWT) ekler.
// İmza Cloudflare'in açık anahtarıyla doğrulanır; yerel ağdan doğrudan gelen ya da
// başlığı elle yazılmış istek geçemez.

const TEAM = (process.env.CF_ACCESS_TEAM || "shrill-cell-5dbb.cloudflareaccess.com").replace(/^https?:\/\//, "").replace(/\/+$/, "");
const ISSUER = `https://${TEAM}`;
const CERTS_URL = `${ISSUER}/cdn-cgi/access/certs`;
const AYAR = "posta_yetkililer";

export class YetkiHatasi extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Jwk = crypto.JsonWebKey & { kid?: string };
let anahtarlar: { at: number; keys: Jwk[] } | null = null;

async function cfAnahtarlari(yenile = false): Promise<Jwk[]> {
  if (!yenile && anahtarlar && Date.now() - anahtarlar.at < 60 * 60 * 1000) return anahtarlar.keys;
  const res = await fetch(CERTS_URL, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Cloudflare anahtarları alınamadı (${res.status}).`);
  const body = (await res.json()) as { keys?: Jwk[] };
  anahtarlar = { at: Date.now(), keys: body.keys ?? [] };
  return anahtarlar.keys;
}

function b64(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

// Cloudflare Access JWT'sini doğrular; geçerliyse e-postayı döndürür.
export async function jwtEposta(token: string): Promise<string | null> {
  const parca = token.split(".");
  if (parca.length !== 3) return null;
  let baslik: { kid?: string; alg?: string };
  let yuk: { iss?: string; exp?: number; nbf?: number; email?: string; aud?: string | string[] };
  try {
    baslik = JSON.parse(b64(parca[0]).toString("utf8"));
    yuk = JSON.parse(b64(parca[1]).toString("utf8"));
  } catch {
    return null;
  }
  if (baslik.alg !== "RS256" || !baslik.kid) return null;
  let jwk = (await cfAnahtarlari()).find((k) => k.kid === baslik.kid);
  if (!jwk) jwk = (await cfAnahtarlari(true)).find((k) => k.kid === baslik.kid);
  if (!jwk) return null;
  const dogru = crypto.verify("RSA-SHA256", Buffer.from(`${parca[0]}.${parca[1]}`), crypto.createPublicKey({ key: jwk, format: "jwk" }), b64(parca[2]));
  if (!dogru) return null;
  const simdi = Date.now() / 1000;
  if (yuk.iss !== ISSUER) return null;
  if (typeof yuk.exp !== "number" || yuk.exp < simdi - 30) return null;
  if (typeof yuk.nbf === "number" && yuk.nbf > simdi + 30) return null;
  const aud = process.env.CF_ACCESS_AUD?.trim();
  if (aud && !(Array.isArray(yuk.aud) ? yuk.aud : [yuk.aud]).includes(aud)) return null;
  return typeof yuk.email === "string" && yuk.email.includes("@") ? yuk.email.toLowerCase() : null;
}

function cerez(req: Request, ad: string): string | null {
  const c = req.headers.get("cookie") ?? "";
  for (const p of c.split(";")) {
    const [k, ...v] = p.trim().split("=");
    if (k === ad) return v.join("=");
  }
  return null;
}

// İsteği yapan kişinin e-postası. Geliştirme ortamında (yerel) Cloudflare yoktur.
export async function istekEposta(req: Request): Promise<string | null> {
  if (process.env.NODE_ENV !== "production") return (process.env.POSTA_DEV_EMAIL || "yerel@gelistirme.test").toLowerCase();
  const token = req.headers.get("cf-access-jwt-assertion") || cerez(req, "CF_Authorization");
  if (!token) return null;
  try {
    return await jwtEposta(token);
  } catch {
    return null;
  }
}

function epostaGecerli(e: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

export function yetkililer(): string[] {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(AYAR) as { value: string } | undefined;
  try {
    const v = JSON.parse(row?.value ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// Sunucudaki .env dosyasına yazılan POSTA_YONETICI her zaman girebilir (kilitlenme olursa kurtarma yolu).
function yedekYetkililer(): string[] {
  return (process.env.POSTA_YONETICI ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(epostaGecerli);
}

export type YetkiDurumu = { eposta: string | null; yetkili: boolean; sahipsiz: boolean };

export async function yetkiDurumu(req: Request): Promise<YetkiDurumu> {
  const eposta = await istekEposta(req);
  const liste = yetkililer();
  return {
    eposta,
    yetkili: Boolean(eposta) && (liste.includes(eposta!) || yedekYetkililer().includes(eposta!)),
    sahipsiz: liste.length === 0,
  };
}

// Her posta API'sinin başında çağrılır; yetkisizse YetkiHatasi atar.
export async function postaYetkisi(req: Request): Promise<string> {
  const d = await yetkiDurumu(req);
  if (!d.eposta) throw new YetkiHatasi("Kimliğiniz doğrulanamadı. Portala Cloudflare girişiyle açın.", 401);
  if (!d.yetkili) throw new YetkiHatasi("Bu bölüm yalnız yetkili kişilere açık.", 403);
  return d.eposta;
}

// Henüz kimse yetkili değilse ilk giren modülü kendine açar. Hesap eklenmeden önce
// görülecek posta olmadığı için bu adımda bir şey açığa çıkmaz.
export async function sahiplen(req: Request): Promise<void> {
  const eposta = await istekEposta(req);
  if (!eposta) throw new YetkiHatasi("Kimliğiniz doğrulanamadı.", 401);
  const db = getDb();
  db.transaction(() => {
    if (yetkililer().length > 0) throw new YetkiHatasi("Bu modülün zaten yetkilisi var.", 409);
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(AYAR, JSON.stringify([eposta]));
  })();
}

export function yetkilileriKaydet(liste: unknown, kaydeden: string): string[] {
  if (!Array.isArray(liste)) throw new Error("Liste geçersiz.");
  const temiz = [...new Set(liste.map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  const hatali = temiz.find((e) => !epostaGecerli(e));
  if (hatali) throw new Error(`"${hatali}" geçerli bir e-posta değil.`);
  if (!temiz.includes(kaydeden) && !yedekYetkililer().includes(kaydeden)) {
    throw new Error("Kendinizi listeden çıkaramazsınız; önce başka bir yetkili sizi çıkarmalı.");
  }
  if (temiz.length > 10) throw new Error("En çok 10 kişi eklenebilir.");
  getDb().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(AYAR, JSON.stringify(temiz));
  return temiz;
}
