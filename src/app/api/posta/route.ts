import { NextRequest, NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { hataYaniti, govde } from "@/lib/posta/api";
import { sonTur, yzSinirDoldu } from "@/lib/posta/ayar";
import { durumDegistir, hesaplar, kuralEkle, mesajlar, mesajSil, onemliSay, sayilar, type Liste } from "@/lib/posta/depo";
import { tur } from "@/lib/posta/toplayici";
import { postaYetkisi } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

function liste(v: string | null): Liste {
  return v === "diger" ? "diger" : "onemli";
}

function anlik(l: Liste) {
  const s = sayilar();
  return {
    liste: l,
    mesajlar: mesajlar(l),
    sayilar: { yeni: s.yeni ?? 0, acil: s.acil ?? 0, yapilacak: s.yapilacak ?? 0, bekleyen: s.bekleyen ?? 0 },
    hesaplar: hesaplar().map((h) => ({ id: h.id, ad: h.ad, adres: h.adres, renk: h.renk, etkin: h.etkin === 1, son_hata: h.son_hata, son_basari: h.son_basari })),
    sonTur: sonTur(),
    gemini: isGeminiConfigured(),
    yzSinir: yzSinirDoldu(),
  };
}

export async function GET(req: NextRequest) {
  try {
    await postaYetkisi(req);
    return NextResponse.json(anlik(liste(req.nextUrl.searchParams.get("liste"))));
  } catch (e) {
    return hataYaniti(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    await postaYetkisi(req);
    const b = await govde(req);
    const id = Number(b.id);
    let ek: Record<string, unknown> = {};
    switch (b.action) {
      case "durum":
        durumDegistir(id, b.durum);
        break;
      case "onemliSay":
        onemliSay(id);
        break;
      case "sil":
        mesajSil(id);
        break;
      case "kural":
        kuralEkle({ tur: b.tur, deger: b.deger, etki: b.etki });
        break;
      case "kontrol": {
        // İlk okumada uzun sürebilir; Cloudflare 100 sn'de isteği keser. 60 sn'yi geçerse
        // kontrol arka planda sürer, liste kendiliğinden güncellenir.
        const r = await Promise.race([tur(), new Promise<null>((res) => setTimeout(() => res(null), 60_000))]);
        ek = r ? { kontrol: r } : { suruyor: true };
        break;
      }
      default:
        throw new Error("Geçersiz işlem.");
    }
    return NextResponse.json({ ...anlik(liste(typeof b.liste === "string" ? b.liste : null)), ...ek });
  } catch (e) {
    return hataYaniti(e);
  }
}
