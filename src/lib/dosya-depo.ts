import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

// Belgeler ve araç bakımları için ortak dosya kuralları: izinli türler, en çok 20 MB,
// diskte rastgele ad (kullanıcının verdiği ad yalnız veritabanında tutulur).

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MIME: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const DATA_DIR = path.join(process.cwd(), "data");

export type Saklanan = { ad: string; yol: string; tip: string; boyut: number };

export async function dosyaSakla(dir: string, file: File): Promise<Saklanan> {
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (!MIME[ext]) throw new Error(`"${file.name}": yalnız PDF, resim, Word ve Excel dosyaları yüklenebilir.`);
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) throw new Error(`"${file.name}": dosya en çok 20 MB olabilir.`);
  fs.mkdirSync(dir, { recursive: true });
  const yol = `${randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(dir, yol), Buffer.from(await file.arrayBuffer()));
  return { ad: file.name.replace(/[\\/]/g, "_").slice(0, 200), yol, tip: MIME[ext], boyut: file.size };
}

export function dosyaOku(dir: string, yol: string): Buffer | null {
  const file = path.join(dir, path.basename(yol));
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

export function dosyaSil(dir: string, yol?: string): void {
  fs.rmSync(yol ? path.join(dir, path.basename(yol)) : dir, { recursive: !yol, force: true });
}
