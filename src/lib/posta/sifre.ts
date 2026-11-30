import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "@/lib/dosya-depo";

// Posta şifreleri ve Microsoft anahtarları veritabanına şifrelenerek yazılır.
// Çözme anahtarı veritabanından ayrı bir dosyadadır (data/posta/.anahtar, depoya girmez):
// data.db tek başına kopyalansa bile şifreler okunamaz.

const ANAHTAR_DOSYASI = path.join(DATA_DIR, "posta", ".anahtar");
let onbellek: Buffer | null = null;

function anahtar(): Buffer {
  if (onbellek) return onbellek;
  if (fs.existsSync(ANAHTAR_DOSYASI)) {
    const k = Buffer.from(fs.readFileSync(ANAHTAR_DOSYASI, "utf8").trim(), "hex");
    if (k.length !== 32) throw new Error("Posta anahtar dosyası bozuk.");
    onbellek = k;
    return k;
  }
  fs.mkdirSync(path.dirname(ANAHTAR_DOSYASI), { recursive: true });
  try {
    fs.writeFileSync(ANAHTAR_DOSYASI, crypto.randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (e) {
    // Aynı anda başka bir istek oluşturduysa onunkini kullan.
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return anahtar();
}

export function sifrele(acik: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", anahtar(), iv);
  const ct = Buffer.concat([c.update(acik, "utf8"), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}`;
}

export function coz(kapali: string): string {
  if (!kapali.startsWith("v1:")) throw new Error("Kayıtlı şifre okunamadı; hesabın şifresini yeniden girin.");
  try {
    const b = Buffer.from(kapali.slice(3), "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", anahtar(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    throw new Error("Kayıtlı şifre çözülemedi (anahtar dosyası değişmiş olabilir); hesabın şifresini yeniden girin.");
  }
}
