import { NextRequest, NextResponse } from "next/server";
import { hataYaniti, govde } from "@/lib/posta/api";
import { sahiplen, yetkiDurumu } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

// Önemli Postalar: giren kişi kim, yetkili mi?
export async function GET(req: NextRequest) {
  return NextResponse.json(await yetkiDurumu(req));
}

// Henüz yetkili yoksa modülü giren kişiye açar.
export async function POST(req: NextRequest) {
  try {
    const b = await govde(req);
    if (b.action !== "sahiplen") throw new Error("Geçersiz işlem.");
    await sahiplen(req);
    return NextResponse.json(await yetkiDurumu(req));
  } catch (e) {
    return hataYaniti(e);
  }
}
