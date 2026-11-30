import getDb from "@/lib/db";
import { askGeminiJson, GeminiHatasi, isGeminiConfigured } from "@/lib/gemini";
import { sendMessage } from "@/lib/telegram";
import { portalAdresi, sonTurKaydet, talimat, telegramAyar, yzKullanimEkle, yzSinirDoldu } from "./ayar";
import { eskileriTemizle, hesapSatirlari, kurallar, type MesajSatir } from "./depo";
import { ayristir, baglan, baglantiHatasi, ekBilgileri, EN_BUYUK_POSTA, kapat, type HesapSatir } from "./imap";
import { hepOnemsiz, kuralUygula, OGRENME_SAYISI, ONEM_AD, sonOnem, topluMu, YZ_CEVAP_TOKEN, YZ_SEMA, yzKullaniciMetni, yzSistemMetni, yzTemizle, type YzSonucu } from "./siniflandir";

// Postaları toplar (5 dakikada bir): yeni postaları kutudan okur, kurallara göre ön değerlendirir,
// sonra yapay zekâya özetletir ve acil olanları seçilen Telegram hesabına bildirir.

const ILK_GUN = 3; // ilk bağlantıda geriye dönük okunacak gün
const TUR_BASINA_POSTA = 40; // hesap başına bir turda en çok
const TUR_BASINA_YZ = 60;
const YZ_EN_COK_DENEME = 5;
const METIN_SINIRI = 30_000;
const ARALIK_MS = 5 * 60 * 1000;

function hesapHatasi(id: number, hata: string | null) {
  const simdi = Date.now();
  getDb()
    .prepare(`UPDATE posta_hesaplar SET son_kontrol = ?, son_hata = ? ${hata ? "" : ", son_basari = ?"} WHERE id = ?`)
    .run(...(hata ? [simdi, hata.slice(0, 400), id] : [simdi, null, simdi, id]));
}

const temizMetin = (s: string) =>
  s
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, METIN_SINIRI);

// Tek hesabın yeni postalarını okur ve kaydeder. Okunan son posta numarası ilerletilir.
export async function hesapOku(h: HesapSatir): Promise<number> {
  const db = getDb();
  const c = await baglan(h);
  let eklenen = 0;
  try {
    const kutu = await c.mailboxOpen("INBOX", { readOnly: true });
    const uv = String(kutu.uidValidity);
    let sonUid = h.son_uid;
    if (h.uidvalidity !== uv || sonUid === null) {
      // İlk bağlantı (ya da kutu sıfırlandı): yalnız son birkaç günün postaları.
      const bulunan = (await c.search({ since: new Date(Date.now() - ILK_GUN * 864e5) }, { uid: true })) || [];
      if (bulunan.length > 0) sonUid = Math.min(...bulunan) - 1;
      else if (Number(kutu.uidNext) > 0) sonUid = Number(kutu.uidNext) - 1;
      else {
        // Sunucu UIDNEXT bildirmiyorsa: kutudaki en büyük numara (eski postalar okunmaz).
        const hepsi = (await c.search({ all: true }, { uid: true })) || [];
        sonUid = hepsi.reduce((a, b) => Math.max(a, b), 0);
      }
      db.prepare("UPDATE posta_hesaplar SET uidvalidity = ?, son_uid = ? WHERE id = ?").run(uv, sonUid, h.id);
    }
    if (Number(kutu.uidNext) > 0 && sonUid + 1 >= Number(kutu.uidNext)) return 0;

    const uidler = ((await c.search({ uid: `${sonUid + 1}:*` }, { uid: true })) || [])
      .filter((u) => u > sonUid!)
      .sort((a, b) => a - b)
      .slice(0, TUR_BASINA_POSTA);
    const kurallarListesi = kurallar();
    const ekle = db.prepare(
      `INSERT OR IGNORE INTO posta_mesajlar
        (hesap_id, uidvalidity, uid, message_id, tarih, gonderen_ad, gonderen_adres, alici, konu, metin, ekler,
         onem, kaynak, neden, yz_durum, created_at, toplu)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const ilerle = db.prepare("UPDATE posta_hesaplar SET son_uid = ? WHERE id = ?");

    for (const uid of uidler) {
      const m = await c.fetchOne(String(uid), { uid: true, envelope: true, internalDate: true, size: true, source: { maxLength: EN_BUYUK_POSTA } }, { uid: true });
      if (m && m.source) {
        let p: Awaited<ReturnType<typeof ayristir>>;
        try {
          p = await ayristir(m.source);
        } catch (e) {
          // Bozuk biçimli posta hesabın okunmasını durdurmasın: başlığıyla kaydedilir.
          ekle.run(
            h.id,
            uv,
            uid,
            (m.envelope?.messageId || "").slice(0, 300) || null,
            m.internalDate ? new Date(m.internalDate).getTime() || Date.now() : Date.now(),
            (m.envelope?.from?.[0]?.name || "").slice(0, 200),
            (m.envelope?.from?.[0]?.address || "").toLowerCase().slice(0, 200),
            "",
            (m.envelope?.subject || "").slice(0, 500),
            `[Postanın içeriği okunamadı: ${e instanceof Error ? e.message : e}. Asıl postaya Outlook'tan bakın.]`.slice(0, 500),
            "[]",
            0,
            "",
            "",
            "bekliyor",
            Date.now(),
            0
          );
          ilerle.run(uid, h.id);
          eklenen++;
          continue;
        }
        const messageId = (p.messageId || m.envelope?.messageId || "").slice(0, 300) || null;
        // Aynı posta patronun başka bir hesabına da geldiyse (yönlendirme vb.) ikinci kez alınmaz.
        const kopya = messageId ? db.prepare("SELECT 1 FROM posta_mesajlar WHERE message_id = ?").get(messageId) : null;
        if (!kopya) {
          const gonderen = p.from?.value?.[0];
          const alicilar = [p.to, p.cc]
            .flatMap((x) => (Array.isArray(x) ? x : x ? [x] : []))
            .flatMap((x) => x.value.map((v) => v.address || ""))
            .filter(Boolean)
            .join(", ")
            .slice(0, 500);
          const tarih = (p.date ?? (m.internalDate ? new Date(m.internalDate) : new Date())).getTime();
          const oz = {
            gonderenAd: (gonderen?.name || "").slice(0, 200),
            gonderenAdres: (gonderen?.address || "").toLowerCase().slice(0, 200),
            konu: (p.subject || "").slice(0, 500),
            metin: temizMetin(p.text || ""),
          };
          const kesik = (m.size ?? 0) > EN_BUYUK_POSTA;
          const ekler = kesik ? [] : ekBilgileri(p);
          const kural = kuralUygula(oz, kurallarListesi);
          const onem = sonOnem(kural.etki, null);
          ekle.run(
            h.id,
            uv,
            uid,
            messageId,
            Number.isFinite(tarih) ? tarih : Date.now(),
            oz.gonderenAd,
            oz.gonderenAdres,
            alicilar,
            oz.konu,
            kesik ? `${oz.metin}\n\n[Posta ${Math.round((m.size ?? 0) / 1048576)} MB; çok büyük olduğu için ekleri alınmadı.]` : oz.metin,
            JSON.stringify(ekler),
            onem,
            kural.etki ? "kural" : "",
            kural.aciklama,
            kural.etki === "yoksay" ? "yok" : "bekliyor",
            Date.now(),
            topluMu(p.headers) ? 1 : 0
          );
          eklenen++;
        }
      }
      ilerle.run(uid, h.id);
    }
    return eklenen;
  } finally {
    await kapat(c);
  }
}

function tarihYaz(ms: number) {
  return new Date(ms).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" });
}

// Bekleyen postaları yapay zekâya değerlendirtir.
export async function yzTuru(): Promise<{ degerlendirilen: number; hata: string | null }> {
  const db = getDb();
  const bekleyen = db
    .prepare("SELECT * FROM posta_mesajlar WHERE yz_durum = 'bekliyor' ORDER BY tarih ASC LIMIT ?")
    .all(TUR_BASINA_YZ) as MesajSatir[];
  if (bekleyen.length === 0) return { degerlendirilen: 0, hata: null };

  const yzsiz = db.prepare("UPDATE posta_mesajlar SET yz_durum = 'yok', neden = ? WHERE id = ?");
  if (!isGeminiConfigured()) {
    for (const m of bekleyen) yzsiz.run(m.neden || "Yapay zekâ anahtarı tanımlı değil; yalnız kurallar uygulandı.", m.id);
    return { degerlendirilen: 0, hata: "Yapay zekâ (Gemini) anahtarı tanımlı değil." };
  }

  const hesapAd = new Map(hesapSatirlari().map((h) => [h.id, `${h.ad} (${h.adres})`]));
  const sistem = yzSistemMetni(talimat());
  const tamam = db.prepare("UPDATE posta_mesajlar SET onem = ?, neden = ?, ozet = ?, yapilacak = ?, kaynak = ?, yz_durum = 'tamam' WHERE id = ?");
  const deneme = db.prepare("UPDATE posta_mesajlar SET yz_deneme = yz_deneme + 1 WHERE id = ?");
  const vazgec = db.prepare("UPDATE posta_mesajlar SET onem = MAX(onem, 2), yz_durum = 'hata', neden = ? WHERE id = ?");
  // Gönderenin son değerlendirmeleri (patronun "önemli değil" dediği 0 sayılır, elle "önemli" dediği bozar).
  const sonDegerler = db.prepare(
    `SELECT CASE WHEN durum = 'onemsiz' THEN 0 ELSE onem END AS onem FROM posta_mesajlar
     WHERE gonderen_adres = ? AND id != ? AND (yz_durum = 'tamam' OR kaynak = 'elle')
     ORDER BY tarih DESC LIMIT ?`
  );
  // Öğrenilerek atlanan postalar: 20'yi geçince bir kez yine sorulur (gönderen değişmiş olabilir).
  const atlanan = db.prepare(
    `SELECT COUNT(*) AS n FROM posta_mesajlar WHERE gonderen_adres = ? AND kaynak = 'ogrenme'
     AND tarih > COALESCE((SELECT MAX(tarih) FROM posta_mesajlar WHERE gonderen_adres = ? AND yz_durum = 'tamam'), 0)`
  );
  const ogren = db.prepare("UPDATE posta_mesajlar SET onem = 0, kaynak = 'ogrenme', yz_durum = 'yok', neden = ? WHERE id = ?");
  let sayi = 0;
  let sonHata: string | null = null;

  for (const m of bekleyen) {
    // 1) Bu gönderenden gelenler hep önemsiz çıktıysa sorma (kuralla önemli sayılanlar hariç).
    if (m.gonderen_adres && m.kaynak !== "kural") {
      const son = (sonDegerler.all(m.gonderen_adres, m.id, OGRENME_SAYISI) as { onem: number }[]).map((x) => x.onem);
      if (hepOnemsiz(son) && (atlanan.get(m.gonderen_adres, m.gonderen_adres) as { n: number }).n < 20) {
        ogren.run("Bu gönderenin son postaları önemsiz çıktı; yapay zekâya sorulmadı.", m.id);
        continue;
      }
    }
    // 2) Günlük bütçe.
    const doldu = yzSinirDoldu();
    if (doldu) {
      yzsiz.run([m.neden, `${doldu}; yalnız kurallar uygulandı, kontrol edin.`].filter(Boolean).join(" · ").slice(0, 300), m.id);
      sonHata = `${doldu}.`;
      continue;
    }
    try {
      const ekler = (JSON.parse(m.ekler) as { ad: string }[]).map((e) => e.ad);
      const cevap = await askGeminiJson<Partial<YzSonucu>>(
        sistem,
        yzKullaniciMetni({
          hesap: hesapAd.get(m.hesap_id) ?? "",
          gonderenAd: m.gonderen_ad,
          gonderenAdres: m.gonderen_adres,
          konu: m.konu,
          tarih: tarihYaz(m.tarih),
          metin: m.metin,
          ekler,
          kural: m.neden,
          toplu: m.toplu === 1,
        }),
        YZ_SEMA,
        YZ_CEVAP_TOKEN
      );
      yzKullanimEkle(cevap.token);
      const r: YzSonucu = yzTemizle(cevap.veri);
      const kuralEtki = m.kaynak === "kural" ? (m.onem === 3 ? "acil" : m.onem === 2 ? "onemli" : null) : null;
      const onem = sonOnem(kuralEtki, r.onem);
      const neden = [m.neden, r.neden].filter(Boolean).join(" · ").slice(0, 300);
      tamam.run(onem, neden, r.ozet, r.yapilacak, m.kaynak === "kural" ? "kural+yz" : "yz", m.id);
      sayi++;
    } catch (e) {
      yzKullanimEkle(e instanceof GeminiHatasi ? e.token : 0);
      sonHata = e instanceof Error ? e.message : String(e);
      deneme.run(m.id);
      // Defalarca değerlendirilemeyen posta kaçmasın diye önemli listesine düşer.
      if (m.yz_deneme + 1 >= YZ_EN_COK_DENEME) vazgec.run(`Yapay zekâ değerlendiremedi, kontrol edin. ${m.neden}`.trim().slice(0, 300), m.id);
      // Kota / bağlantı sorunu ise bu turu bırak; sonraki turda yeniden denenir.
      if (/\(429\)|\(5\d\d\)|zaman aşımı|fetch failed/i.test(sonHata)) break;
    }
  }
  return { degerlendirilen: sayi, hata: sonHata };
}

function kacis(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function bildirimMetni(m: Pick<MesajSatir, "id" | "gonderen_ad" | "gonderen_adres" | "konu" | "ozet" | "yapilacak" | "tarih" | "onem">, hesap: string, portal: string): string {
  return [
    `📧 <b>${ONEM_AD[m.onem] ?? "Önemli"} posta</b> — ${kacis(hesap)}`,
    `<b>Gönderen:</b> ${kacis(m.gonderen_ad || m.gonderen_adres)}`,
    `<b>Konu:</b> ${kacis(m.konu || "(konu yok)")}`,
    `<b>Tarih:</b> ${tarihYaz(m.tarih)}`,
    m.ozet ? `\n${kacis(m.ozet.slice(0, 700))}` : "",
    m.yapilacak ? `\n👉 ${kacis(m.yapilacak)}` : "",
    `\n<a href="${portal}/posta?m=${m.id}">Portalda aç</a>`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Acil postaları seçilen Telegram hesabına bildirir (yalnız son 24 saatte gelenler).
export async function bildir(): Promise<number> {
  const db = getDb();
  const ayar = telegramAyar();
  const adaylar = db
    .prepare("SELECT * FROM posta_mesajlar WHERE onem = 3 AND bildirildi = 0 AND durum != 'onemsiz' AND yz_durum != 'bekliyor' ORDER BY tarih")
    .all() as MesajSatir[];
  const isaretle = db.prepare("UPDATE posta_mesajlar SET bildirildi = 1 WHERE id = ?");
  if (!ayar.acik || !ayar.chatId) {
    // Bildirim kapalıyken gelenler, açılınca toplu gönderilmesin.
    for (const m of adaylar) isaretle.run(m.id);
    return 0;
  }
  const hesapAd = new Map(hesapSatirlari().map((h) => [h.id, h.ad || h.adres]));
  const portal = portalAdresi();
  let gonderilen = 0;
  for (const m of adaylar) {
    if (m.tarih < Date.now() - 24 * 3600 * 1000) {
      isaretle.run(m.id);
      continue;
    }
    await sendMessage(ayar.chatId, bildirimMetni(m, hesapAd.get(m.hesap_id) ?? "", portal));
    isaretle.run(m.id);
    gonderilen++;
  }
  return gonderilen;
}

export type TurSonucu = { hesaplar: { id: number; eklenen: number; hata: string | null }[]; yz: { degerlendirilen: number; hata: string | null }; bildirilen: number; hata: string | null };

// Bütün etkin hesapları bir kez okur, değerlendirir, bildirir. Aynı anda iki tur çalışmaz.
const g = globalThis as unknown as { __postaTur?: Promise<TurSonucu> | null; __postaZamanlayici?: boolean };

export function tur(): Promise<TurSonucu> {
  if (g.__postaTur) return g.__postaTur;
  g.__postaTur = (async () => {
    const bas = Date.now();
    const sonuc: TurSonucu = { hesaplar: [], yz: { degerlendirilen: 0, hata: null }, bildirilen: 0, hata: null };
    try {
      for (const h of hesapSatirlari(true)) {
        try {
          const eklenen = await hesapOku(h);
          hesapHatasi(h.id, null);
          sonuc.hesaplar.push({ id: h.id, eklenen, hata: null });
        } catch (e) {
          const hata = e instanceof Error && e.message ? e.message : baglantiHatasi(e);
          hesapHatasi(h.id, hata);
          sonuc.hesaplar.push({ id: h.id, eklenen: 0, hata });
        }
      }
      sonuc.yz = await yzTuru();
      try {
        sonuc.bildirilen = await bildir();
      } catch (e) {
        sonuc.hata = `Telegram bildirimi gönderilemedi: ${e instanceof Error ? e.message : e}`;
      }
      eskileriTemizle();
    } catch (e) {
      sonuc.hata = e instanceof Error ? e.message : String(e);
    }
    sonTurKaydet({ at: Date.now(), sure: Date.now() - bas, hata: sonuc.hata ?? sonuc.yz.hata });
    return sonuc;
  })().finally(() => {
    g.__postaTur = null;
  });
  return g.__postaTur;
}

export function startPostaScheduler() {
  if (g.__postaZamanlayici) return;
  g.__postaZamanlayici = true;
  const calistir = () => {
    tur().catch((e) => console.error("[posta] tur hatası:", e));
  };
  setTimeout(calistir, 60_000);
  setInterval(calistir, ARALIK_MS);
}
