import fs from "fs";
import { NextRequest, NextResponse } from "next/server";
import { getStatus } from "@/lib/wa-cloud";
import {
  LOGO_PATH,
  durumlariYenile,
  onayaGonder,
  onerilenKategori,
  sablonlar,
  type MetaKategori,
  type SablonSatir,
} from "@/lib/wa-templates";

// Şablonlar sayfasındaki "Meta onayı" bölümü.
// GET  -> şablonların Meta onay durumu
// POST -> action: gonder {id, kategori, logolu} | yenile

function ozet(s: SablonSatir) {
  return {
    id: s.id,
    metaName: s.meta_name,
    status: s.meta_status,
    category: s.meta_category,
    reason: s.meta_reason,
    header: s.meta_header === 1,
    updatedAt: s.meta_updated_at,
    // Gönderildikten sonra portal metni değiştiyse Meta'daki onaylı metin eskidir.
    changed: Boolean(s.meta_id) && s.meta_source !== s.body,
    suggested: onerilenKategori(s.name, s.body),
  };
}

function anlik(list: SablonSatir[]) {
  return {
    connected: getStatus().connected,
    hasLogo: fs.existsSync(LOGO_PATH),
    templates: list.map(ozet),
  };
}

export async function GET() {
  try {
    return NextResponse.json(anlik(sablonlar()));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Okunamadı." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "gonder") {
      const id = Number(body?.id);
      const kategori = String(body?.kategori || "");
      if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Şablon seçilmedi." }, { status: 400 });
      if (kategori !== "UTILITY" && kategori !== "MARKETING") {
        return NextResponse.json({ error: "Kategori seçin." }, { status: 400 });
      }
      await onayaGonder(id, kategori as MetaKategori, body?.logolu === true);
      return NextResponse.json(anlik(sablonlar()));
    }

    if (action === "yenile") {
      return NextResponse.json(anlik(await durumlariYenile()));
    }

    return NextResponse.json({ error: "Geçersiz işlem." }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "İşlem başarısız." }, { status: 500 });
  }
}
