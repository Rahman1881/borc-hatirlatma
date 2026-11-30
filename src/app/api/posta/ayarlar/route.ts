import { NextRequest, NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { isTelegramConfigured, listChats, sendMessage } from "@/lib/telegram";
import { hataYaniti, govde } from "@/lib/posta/api";
import {
  microsoftAyar,
  microsoftKaydet,
  sonTur,
  talimat,
  talimatKaydet,
  telegramAyar,
  telegramKaydet,
  TALIMAT_SINIRI,
  yzKullanimOzeti,
  yzSinirKaydet,
} from "@/lib/posta/ayar";
import { HAZIR_SUNUCULAR, hesapGuncelle, hesaplar, hesapSatiri, hesapSil, imapHesapKaydet, kuralEkle, kurallar, kuralSil, RENKLER } from "@/lib/posta/depo";
import { dene } from "@/lib/posta/imap";
import { geriDonusAdresi } from "@/lib/posta/microsoft";
import { postaYetkisi, yetkililer, yetkilileriKaydet } from "@/lib/posta/yetki";

export const dynamic = "force-dynamic";

function anlik(ben: string) {
  return {
    ben,
    hesaplar: hesaplar(),
    kurallar: kurallar(),
    talimat: talimat(),
    telegram: telegramAyar(),
    telegramHazir: isTelegramConfigured(),
    // Yalnız botu kullanma izni verilmiş kişiler seçilebilir.
    sohbetler: listChats()
      .filter((c) => c.allowed)
      .map((c) => ({ chatId: c.chatId, name: c.name })),
    microsoft: { ...microsoftAyar(), geriDonus: geriDonusAdresi() },
    yetkililer: yetkililer(),
    hazir: HAZIR_SUNUCULAR,
    renkler: RENKLER,
    yz: { gemini: isGeminiConfigured(), ...yzKullanimOzeti() },
    talimatSiniri: TALIMAT_SINIRI,
    sonTur: sonTur(),
  };
}

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(anlik(await postaYetkisi(req)));
  } catch (e) {
    return hataYaniti(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ben = await postaYetkisi(req);
    const b = await govde(req);
    let ek: Record<string, unknown> = {};
    switch (b.action) {
      case "imapHesap": {
        const r = await imapHesapKaydet(b);
        ek = { posta: r.posta };
        break;
      }
      case "hesapGuncelle":
        hesapGuncelle(b);
        break;
      case "hesapSil":
        hesapSil(Number(b.id));
        break;
      case "hesapDene": {
        const h = hesapSatiri(Number(b.id));
        if (!h) throw new Error("Hesap bulunamadı.");
        ek = { posta: await dene(h) };
        break;
      }
      case "kuralEkle":
        kuralEkle(b);
        break;
      case "kuralSil":
        kuralSil(Number(b.id));
        break;
      case "talimat":
        talimatKaydet(b.talimat);
        break;
      case "telegram": {
        if (typeof b.chatId === "string" && b.chatId && !listChats().some((c) => c.allowed && c.chatId === b.chatId)) {
          throw new Error("Bu Telegram hesabı botu kullanma iznine sahip değil.");
        }
        telegramKaydet({ acik: b.acik, chatId: b.chatId });
        break;
      }
      case "telegramDene": {
        const t = telegramAyar();
        if (!t.chatId) throw new Error("Önce Telegram hesabını seçin.");
        await sendMessage(t.chatId, "📧 Önemli Postalar: bildirimler bu hesaba gelecek. (Deneme mesajı)");
        break;
      }
      case "microsoft":
        microsoftKaydet(b);
        break;
      case "yetkililer":
        yetkilileriKaydet(b.liste, ben);
        break;
      case "yzSinir":
        yzSinirKaydet({ posta: b.posta, token: b.token });
        break;
      default:
        throw new Error("Geçersiz işlem.");
    }
    return NextResponse.json({ ...anlik(ben), ...ek });
  } catch (e) {
    return hataYaniti(e);
  }
}
