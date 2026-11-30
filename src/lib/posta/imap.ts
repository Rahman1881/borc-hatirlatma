import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import { coz } from "./sifre";
import { erisimAnahtari } from "./microsoft";

// Posta kutusuna bağlantı — YALNIZ OKUMA. Gelen kutusu salt-okunur (EXAMINE) açılır ve
// içerik BODY.PEEK ile alınır: postalar okundu olarak işaretlenmez, silinmez, taşınmaz.

export type HesapSatir = {
  id: number;
  ad: string;
  adres: string;
  tur: "imap" | "microsoft";
  host: string;
  port: number;
  kullanici: string;
  gizli: string;
  renk: string;
  etkin: number;
  uidvalidity: string | null;
  son_uid: number | null;
  son_kontrol: number | null;
  son_basari: number | null;
  son_hata: string | null;
  created_at: number;
};

export const EN_BUYUK_POSTA = 25 * 1024 * 1024;

export async function baglan(h: Pick<HesapSatir, "id" | "tur" | "host" | "port" | "kullanici" | "gizli">): Promise<ImapFlow> {
  const auth = h.tur === "microsoft" ? { user: h.kullanici, accessToken: await erisimAnahtari(h) } : { user: h.kullanici, pass: coz(h.gizli) };
  // 993: baştan TLS. Diğer portlarda STARTTLS zorunlu: şifre hiçbir zaman açık metin gitmez.
  // (Yalnız geliştirmede, yerel test sunucusu için açık bağlantıya izin verilir.)
  const yerelTest = process.env.NODE_ENV !== "production" && h.host === "127.0.0.1";
  const c = new ImapFlow({
    host: h.host,
    port: h.port,
    secure: h.port === 993,
    doSTARTTLS: h.port === 993 || yerelTest ? undefined : true,
    auth,
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 30_000,
    greetingTimeout: 20_000,
    socketTimeout: 120_000,
  });
  // Bağlantı hatası olayını dinlemezsek süreç çöker.
  c.on("error", () => {});
  try {
    await c.connect();
  } catch (e) {
    c.close();
    throw new Error(baglantiHatasi(e));
  }
  return c;
}

export async function kapat(c: ImapFlow) {
  try {
    await c.logout();
  } catch {
    c.close();
  }
}

export function baglantiHatasi(e: unknown): string {
  const x = e as { authenticationFailed?: boolean; responseText?: string; code?: string; message?: string };
  const m = `${x?.responseText ?? ""} ${x?.message ?? ""}`;
  if (x?.authenticationFailed || /AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed|authentication failed/i.test(m)) {
    return "Giriş reddedildi: kullanıcı adı ya da şifre yanlış. Gmail'de normal şifre değil “uygulama şifresi” gerekir.";
  }
  if (x?.code === "ENOTFOUND") return "Posta sunucusu bulunamadı; sunucu adını kontrol edin.";
  if (x?.code === "ECONNREFUSED" || x?.code === "ETIMEDOUT" || /timeout/i.test(m)) return "Posta sunucusuna bağlanılamadı (zaman aşımı); sunucu adı ve portu kontrol edin.";
  return (x?.responseText || x?.message || "Bağlantı kurulamadı.").slice(0, 300);
}

// Bağlantıyı dener; gelen kutusundaki posta sayısını döndürür.
export async function dene(h: Pick<HesapSatir, "id" | "tur" | "host" | "port" | "kullanici" | "gizli">): Promise<number> {
  const c = await baglan(h);
  try {
    const kutu = await c.mailboxOpen("INBOX", { readOnly: true });
    return kutu.exists;
  } finally {
    await kapat(c);
  }
}

export type EkBilgi = { ad: string; tip: string; boyut: number };

export function ekleriAl(p: ParsedMail): ParsedMail["attachments"] {
  // Metnin içine gömülü küçük resimler (imza logosu vb.) ek sayılmaz.
  return p.attachments.filter((a) => a.contentDisposition === "attachment" || (Boolean(a.filename) && !a.related));
}

export function ekBilgileri(p: ParsedMail): EkBilgi[] {
  return ekleriAl(p).map((a, i) => ({ ad: (a.filename || `ek-${i + 1}`).replace(/[\\/]/g, "_").slice(0, 200), tip: a.contentType || "application/octet-stream", boyut: a.size }));
}

export async function ayristir(kaynak: Buffer): Promise<ParsedMail> {
  return simpleParser(kaynak, { skipImageLinks: true, skipTextToHtml: true });
}

// Bir postanın ekini kutudan okur (ekler sunucu diskine yazılmaz).
export async function ekGetir(h: HesapSatir, uidvalidity: string, uid: number, sira: number): Promise<{ ad: string; tip: string; data: Buffer }> {
  const c = await baglan(h);
  try {
    const kutu = await c.mailboxOpen("INBOX", { readOnly: true });
    if (String(kutu.uidValidity) !== uidvalidity) throw new Error("Posta kutusu değişmiş; bu postanın eki artık okunamıyor.");
    const m = await c.fetchOne(String(uid), { uid: true, source: { maxLength: EN_BUYUK_POSTA } }, { uid: true });
    if (!m || !m.source) throw new Error("Posta kutuda bulunamadı (silinmiş ya da taşınmış olabilir).");
    const ekler = ekleriAl(await ayristir(m.source));
    const ek = ekler[sira];
    if (!ek) throw new Error("Ek bulunamadı.");
    return { ad: (ek.filename || `ek-${sira + 1}`).replace(/[\\/]/g, "_"), tip: ek.contentType || "application/octet-stream", data: ek.content };
  } finally {
    await kapat(c);
  }
}
