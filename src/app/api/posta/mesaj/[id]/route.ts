import { NextRequest, NextResponse } from "next/server";
import { hataYaniti } from "@/lib/posta/api";
import { durumDegistir, mesajDetay } from "@/lib/posta/depo";
import { postaYetkisi } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

// Postanın tamamı (düz metin). Yeni posta açılınca "görüldü" olur.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await postaYetkisi(req);
    const id = Number((await params).id);
    let m = mesajDetay(id);
    if (!m) return NextResponse.json({ error: "Posta bulunamadı." }, { status: 404 });
    if (m.durum === "yeni" && m.onem >= 2) {
      durumDegistir(id, "goruldu");
      m = { ...m, durum: "goruldu" };
    }
    return NextResponse.json(m);
  } catch (e) {
    return hataYaniti(e);
  }
}
