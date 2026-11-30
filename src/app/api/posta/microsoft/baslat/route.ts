import { NextRequest, NextResponse } from "next/server";
import { hataYaniti } from "@/lib/posta/api";
import { izinAdresi } from "@/lib/posta/microsoft";
import { postaYetkisi } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

// Hotmail / Outlook.com: Microsoft'un izin sayfasına yönlendirir.
//  GET ?ad=<görünen ad>[&hesap=<yenilenecek hesap id>]
export async function GET(req: NextRequest) {
  try {
    const ben = await postaYetkisi(req);
    const q = req.nextUrl.searchParams;
    const hesap = Number(q.get("hesap")) || null;
    return NextResponse.redirect(izinAdresi(ben, q.get("ad") ?? "", hesap));
  } catch (e) {
    return hataYaniti(e);
  }
}
