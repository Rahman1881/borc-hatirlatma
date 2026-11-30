import { NextRequest, NextResponse } from "next/server";
import { hataYaniti } from "@/lib/posta/api";
import { hesapSatiri, mesajSatiri } from "@/lib/posta/depo";
import { ekGetir } from "@/lib/posta/imap";
import { postaYetkisi } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

const TARAYICIDA = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"]);

// Postanın ekini posta kutusundan okuyup verir (ekler sunucuya kaydedilmez).
//  GET ?mesaj=<id>&i=<ek sırası>[&indir=1]
export async function GET(req: NextRequest) {
  try {
    await postaYetkisi(req);
    const q = req.nextUrl.searchParams;
    const m = mesajSatiri(Number(q.get("mesaj")));
    if (!m) return NextResponse.json({ error: "Posta bulunamadı." }, { status: 404 });
    const h = hesapSatiri(m.hesap_id);
    if (!h) return NextResponse.json({ error: "Postanın hesabı silinmiş." }, { status: 404 });
    const ek = await ekGetir(h, m.uidvalidity, m.uid, Number(q.get("i")));
    const tip = ek.tip.toLowerCase();
    const inline = TARAYICIDA.has(tip) && !q.has("indir");
    const ascii = ek.ad.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new NextResponse(new Uint8Array(ek.data), {
      headers: {
        "Content-Type": inline ? tip : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(ek.ad)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return hataYaniti(e);
  }
}
