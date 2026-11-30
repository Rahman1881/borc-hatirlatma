import { NextRequest, NextResponse } from "next/server";
import getDb from "@/lib/db";
import { yoGetAll, type YoPurchase } from "@/lib/yakit-ofisi";
import { YO_FUEL_NAMES, YO_TOLL_FUEL_TYPES } from "@/lib/yo-fuel";

export const dynamic = "force-dynamic";

// Şirket aracının Yakıt Ofisi alımları (plakaya göre). Yakıt Ofisi'nden yalnız okunur.
//  GET ?varlik=<araç id>&gun=30|90|180|365
const GUNLER = new Set([30, 90, 180, 365]);
const FIELDS = "id,plate,fuelType,purchaseType,liter,unitPrice,totalAmount,totalAmountDiscounted,processDate,kilometer,dealer";

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function GET(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get("varlik"));
    const gunIstek = Number(req.nextUrl.searchParams.get("gun"));
    const gun = GUNLER.has(gunIstek) ? gunIstek : 90;
    const arac = getDb().prepare("SELECT ad FROM belge_varliklar WHERE id = ? AND tur = 'arac'").get(id) as { ad: string } | undefined;
    if (!arac) return NextResponse.json({ error: "Araç bulunamadı." }, { status: 404 });
    const plaka = arac.ad.toUpperCase().replace(/\s+/g, "");

    const bugun = new Date();
    const from = iso(new Date(bugun.getTime() - (gun - 1) * 86400000));
    const to = iso(new Date(bugun.getTime() + 86400000)); // Yakıt Ofisi'nde To hariç
    const items = await yoGetAll<YoPurchase>("purchases", { Plate: plaka, From: from, To: to, Fields: FIELDS });

    const alimlar = items
      // Plaka süzgeci Yakıt Ofisi'nde; yine de başka plaka gelirse alınmaz.
      .filter((x) => String(x.plate ?? "").toUpperCase().replace(/\s+/g, "") === plaka)
      .map((x) => {
        const hgs = x.purchaseType === 2 || x.purchaseType === "Toll" || YO_TOLL_FUEL_TYPES.has(String(x.fuelType));
        const indirimli = Number(x.totalAmountDiscounted);
        return {
          id: x.id,
          tarih: String(x.processDate ?? ""),
          urun: YO_FUEL_NAMES[String(x.fuelType)] ?? (hgs ? "HGS" : "—"),
          hgs,
          litre: Number(x.liter) || 0,
          tutar: indirimli > 0 ? indirimli : Number(x.totalAmount) || 0,
          km: Number(x.kilometer) > 0 ? Number(x.kilometer) : null,
          istasyon: [x.dealer?.name, x.dealer?.city].map((s) => String(s ?? "").trim()).filter(Boolean).join(" - "),
        };
      })
      .sort((a, b) => b.tarih.localeCompare(a.tarih));

    return NextResponse.json({ plaka, gun, from, alimlar });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Yakıt Ofisi verisi alınamadı." }, { status: 400 });
  }
}
