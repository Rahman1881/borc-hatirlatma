import { NextRequest, NextResponse } from "next/server";
import { portalAdresi } from "@/lib/posta/ayar";
import { geriDonus } from "@/lib/posta/microsoft";
import { postaYetkisi } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

// Microsoft izin sayfasından dönüş. Sonuç Hesaplar sayfasında gösterilir.
export async function GET(req: NextRequest) {
  const kok = process.env.NODE_ENV === "production" ? portalAdresi() : req.nextUrl.origin;
  const git = (q: Record<string, string>) => NextResponse.redirect(`${kok}/posta/hesaplar?${new URLSearchParams(q)}`);
  try {
    const ben = await postaYetkisi(req);
    const q = req.nextUrl.searchParams;
    if (q.get("error")) {
      return git({ ms: "hata", mesaj: q.get("error") === "access_denied" ? "İzin verilmedi." : (q.get("error_description") || q.get("error") || "").slice(0, 200) });
    }
    const r = await geriDonus(q.get("code") ?? "", q.get("state") ?? "", ben);
    return git({ ms: "ok", adres: r.adres, yeni: r.yeni ? "1" : "0" });
  } catch (e) {
    return git({ ms: "hata", mesaj: (e instanceof Error ? e.message : "Bağlanamadı.").slice(0, 300) });
  }
}
