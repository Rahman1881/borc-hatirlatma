import { NextRequest, NextResponse } from "next/server";
import { addBakimDosya } from "@/lib/arac-bakim";

export const dynamic = "force-dynamic";

// Bir bakım kaydına dosya (fatura, fiş fotoğrafı) yükler (multipart: bakimId + dosya[, dosya…]).
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const bakimId = Number(form.get("bakimId"));
    const files = form.getAll("dosya").filter((f): f is File => typeof f !== "string");
    if (!bakimId || files.length === 0) return NextResponse.json({ error: "Dosya bulunamadı." }, { status: 400 });
    const saved = [];
    for (const f of files) saved.push(await addBakimDosya(bakimId, f));
    return NextResponse.json({ ok: true, dosyalar: saved });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Dosya yüklenemedi." }, { status: 400 });
  }
}
