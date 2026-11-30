// Şirket araçlarının bakım işleri, varsayılan aralıklar ve "sonraki değişim" tahmini.
// Bu dosya tarayıcıda da kullanılır; sunucuya özel bir şey içe aktarmaz.
//
// Aralıklar üretici değerleri değil; sektörde yaygın, temkinli değerlerdir (Kasım 2026'da
// yöneticinin onayıyla). Yönetici sınıf bazında (Bakım Aralıkları sayfası) ve araç bazında
// değiştirebilir. "Hangisi önce dolarsa": km ya da süre.

export type Sinif = "binek" | "elektrikli" | "agir";

export const SINIF_AD: Record<Sinif, string> = {
  binek: "Binek",
  elektrikli: "Elektrikli binek",
  agir: "Ağır vasıta / tanker",
};
export const SINIFLAR = Object.keys(SINIF_AD) as Sinif[];

export function isSinif(v: unknown): v is Sinif {
  return typeof v === "string" && v in SINIF_AD;
}

export const BAKIM_ISLERI: { kod: string; ad: string }[] = [
  { kod: "motor_yagi", ad: "Motor yağı + yağ filtresi" },
  { kod: "hava_filtresi", ad: "Hava filtresi" },
  { kod: "polen_filtresi", ad: "Polen filtresi" },
  { kod: "yakit_filtresi", ad: "Yakıt filtresi" },
  { kod: "buji", ad: "Buji" },
  { kod: "gresleme", ad: "Gresleme" },
  { kod: "lastik", ad: "Lastik" },
  { kod: "aku", ad: "Akü" },
  { kod: "fren_balata", ad: "Fren balatası" },
  { kod: "fren_disk", ad: "Fren diski / kampana" },
  { kod: "fren_hidrolik", ad: "Fren hidroliği" },
  { kod: "triger", ad: "Triger / V kayışı" },
  { kod: "antifriz", ad: "Antifriz" },
  { kod: "sanziman_yagi", ad: "Şanzıman yağı" },
  { kod: "diferansiyel_yagi", ad: "Diferansiyel yağı" },
];
export const ISLER_AD: Record<string, string> = Object.fromEntries(BAKIM_ISLERI.map((i) => [i.kod, i.ad]));
export const isBakimIsi = (v: unknown): v is string => typeof v === "string" && v in ISLER_AD;

// km: kaç km'de bir; ay: kaç ayda bir. İkisi de boşsa iş o sınıfta takip edilmez.
export type Aralik = { km: number | null; ay: number | null };
export type AralikTablosu = Record<Sinif, Record<string, Aralik | null>>;

const A = (km: number | null, ay: number | null): Aralik => ({ km, ay });

export const VARSAYILAN_ARALIKLAR: AralikTablosu = {
  binek: {
    motor_yagi: A(10000, 12),
    hava_filtresi: A(30000, 24),
    polen_filtresi: A(15000, 12),
    yakit_filtresi: A(40000, 24),
    buji: A(40000, 48),
    lastik: A(50000, 60),
    aku: A(null, 48),
    fren_balata: A(40000, null),
    fren_disk: A(80000, null),
    fren_hidrolik: A(null, 24),
    triger: A(90000, 60),
    antifriz: A(null, 48),
    sanziman_yagi: A(60000, 48),
  },
  elektrikli: {
    hava_filtresi: A(30000, 24),
    polen_filtresi: A(15000, 12),
    lastik: A(40000, 60),
    aku: A(null, 48),
    fren_balata: A(40000, null),
    fren_disk: A(80000, null),
    fren_hidrolik: A(null, 24),
    antifriz: A(null, 48),
    sanziman_yagi: A(60000, 48),
  },
  agir: {
    motor_yagi: A(30000, 12),
    yakit_filtresi: A(30000, 12),
    hava_filtresi: A(40000, 12),
    polen_filtresi: A(null, 12),
    gresleme: A(10000, 3),
    lastik: A(100000, 60),
    aku: A(null, 36),
    fren_balata: A(60000, null),
    fren_disk: A(150000, null),
    sanziman_yagi: A(100000, 24),
    diferansiyel_yagi: A(100000, 24),
    antifriz: A(null, 24),
  },
};

// Kalan km bu değerin altına inince ya da kalan süre 30 günün altına inince "yaklaşıyor".
export const YAKLASMA_KM: Record<Sinif, number> = { binek: 1000, elektrikli: 1000, agir: 2000 };
export const YAKLASMA_GUN = 30;

// Araç bazında değişiklik: aralık ya da { kapali: true } (bu araçta takip edilmez).
export type AracAralik = Aralik | { kapali: true };
export type AracAraliklari = Record<string, AracAralik>;

export function temizAralik(v: unknown): Aralik | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const sayi = (x: unknown, max: number) => {
    const n = Math.round(Number(x));
    return x !== null && x !== "" && x !== undefined && Number.isFinite(n) && n > 0 && n <= max ? n : null;
  };
  const km = sayi(r.km, 2_000_000);
  const ay = sayi(r.ay, 240);
  return km || ay ? { km, ay } : null;
}

// Sınıf tablosu + araç değişiklikleri = bu araçta geçerli aralıklar.
export function aracAraliklari(sinif: Sinif, tablo: AralikTablosu, arac: AracAraliklari): Record<string, Aralik> {
  const out: Record<string, Aralik> = {};
  for (const { kod } of BAKIM_ISLERI) {
    const o = arac[kod];
    if (o && "kapali" in o) continue;
    const a = o ?? tablo[sinif]?.[kod] ?? null;
    if (a && (a.km || a.ay)) out[kod] = a;
  }
  return out;
}

// --- Tahmin ---------------------------------------------------------------------

export type KmOkuma = { tarih: string; km: number };
export type BakimOzet = { id: number; tarih: string; km: number | null; isler: string[] };

export type KmDurum = {
  sonKm: number | null;
  sonTarih: string | null;
  gunlukKm: number | null; // ortalama
  ortalamaKaynak: "olcum" | "elle" | null;
  tahminiBugun: number | null; // son okuma + ortalama × geçen gün
};

export type PlanDurum = "kayit_yok" | "gecti" | "yakin" | "iyi";
export type PlanSatir = {
  kod: string;
  ad: string;
  aralik: Aralik;
  son: { bakimId: number; tarih: string; km: number | null } | null;
  hedefKm: number | null;
  hedefTarih: string | null; // süre sınırı
  kalanKm: number | null;
  tahminiTarih: string | null; // km ve süreden önce dolanın tarihi (km için ortalamayla tahmin)
  kalanGun: number | null;
  durum: PlanDurum;
};

const DAY = 86400000;
const ms = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const gunFarki = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);

export function ayEkle(tarih: string, ay: number): string {
  const [y, m, d] = tarih.split("-").map(Number);
  const hedef = new Date(Date.UTC(y, m - 1 + ay, 1));
  const sonGun = new Date(Date.UTC(hedef.getUTCFullYear(), hedef.getUTCMonth() + 1, 0)).getUTCDate();
  hedef.setUTCDate(Math.min(d, sonGun));
  return iso(hedef.getTime());
}

// Ortalama: son bir yıldaki ilk ve son okuma arası. Son bir yılda en az 14 günlük aralık yoksa
// (ör. yalnız eski bir bakım km'si ve bugünkü km girilmişse) son okumadan en az 14 gün önceki
// en yakın okuma kullanılır. O da yoksa yöneticinin girdiği aylık km kullanılır.
export function kmDurumu(okumalar: KmOkuma[], aylikKm: number | null, bugun: string): KmDurum {
  const sirali = okumalar.filter((o) => o.km > 0).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.km - b.km);
  const son = sirali.at(-1) ?? null;
  let gunlukKm: number | null = null;
  let ortalamaKaynak: KmDurum["ortalamaKaynak"] = null;
  if (son) {
    const pencere = sirali.filter((o) => gunFarki(o.tarih, son.tarih) <= 365);
    let ilk = pencere[0];
    if (gunFarki(ilk.tarih, son.tarih) < 14) ilk = sirali.filter((o) => gunFarki(o.tarih, son.tarih) >= 14).at(-1) ?? ilk;
    const gun = gunFarki(ilk.tarih, son.tarih);
    if (gun >= 14 && son.km > ilk.km) {
      gunlukKm = (son.km - ilk.km) / gun;
      ortalamaKaynak = "olcum";
    }
  }
  if (gunlukKm === null && aylikKm && aylikKm > 0) {
    gunlukKm = aylikKm / 30;
    ortalamaKaynak = "elle";
  }
  const gecen = son ? Math.max(0, gunFarki(son.tarih, bugun)) : 0;
  return {
    sonKm: son?.km ?? null,
    sonTarih: son?.tarih ?? null,
    gunlukKm,
    ortalamaKaynak,
    tahminiBugun: son ? Math.round(son.km + (gunlukKm ?? 0) * gecen) : null,
  };
}

export function bakimPlani(araliklar: Record<string, Aralik>, bakimlar: BakimOzet[], km: KmDurum, sinif: Sinif, bugun: string): PlanSatir[] {
  const sirali = [...bakimlar].sort((a, b) => b.tarih.localeCompare(a.tarih) || (b.km ?? 0) - (a.km ?? 0) || b.id - a.id);
  const guncelKm = km.tahminiBugun ?? km.sonKm;
  const satirlar = BAKIM_ISLERI.filter((i) => araliklar[i.kod]).map(({ kod, ad }): PlanSatir => {
    const aralik = araliklar[kod];
    const b = sirali.find((x) => x.isler.includes(kod));
    const bos: PlanSatir = { kod, ad, aralik, son: null, hedefKm: null, hedefTarih: null, kalanKm: null, tahminiTarih: null, kalanGun: null, durum: "kayit_yok" };
    if (!b) return bos;
    const hedefKm = aralik.km && b.km ? b.km + aralik.km : null;
    const hedefTarih = aralik.ay ? ayEkle(b.tarih, aralik.ay) : null;
    const kalanKm = hedefKm !== null && guncelKm !== null ? hedefKm - guncelKm : null;
    const kmTarih =
      kalanKm !== null && km.gunlukKm && km.gunlukKm > 0 ? iso(ms(bugun) + Math.max(0, Math.ceil(kalanKm / km.gunlukKm)) * DAY) : null;
    const tahminiTarih = [hedefTarih, kmTarih].filter((x): x is string => !!x).sort()[0] ?? null;
    const kalanGun = tahminiTarih ? gunFarki(bugun, tahminiTarih) : null;
    const gecti = (kalanKm !== null && kalanKm <= 0) || (hedefTarih !== null && hedefTarih < bugun);
    const yakin = (kalanKm !== null && kalanKm <= YAKLASMA_KM[sinif]) || (kalanGun !== null && kalanGun <= YAKLASMA_GUN);
    return {
      ...bos,
      son: { bakimId: b.id, tarih: b.tarih, km: b.km },
      hedefKm,
      hedefTarih,
      kalanKm,
      tahminiTarih,
      kalanGun,
      durum: gecti ? "gecti" : yakin ? "yakin" : "iyi",
    };
  });
  const sira: Record<PlanDurum, number> = { gecti: 0, yakin: 1, iyi: 2, kayit_yok: 3 };
  return satirlar.sort((a, b) => sira[a.durum] - sira[b.durum] || (a.kalanGun ?? 1e9) - (b.kalanGun ?? 1e9));
}

export const kmYaz = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${Math.round(n).toLocaleString("tr-TR")} km`);

const trTarih = (iso: string | null) => (iso ? iso.split("-").reverse().join(".") : "—");

// "1.200 km geçti", "800 km kaldı, tahminen 12.01.2027", "son tarih 30.11.2027" gibi kısa durum.
export function bakimDurumYazi(s: PlanSatir, bugun: string): string {
  const p: string[] = [];
  if (s.kalanKm !== null) p.push(s.kalanKm <= 0 ? `${kmYaz(-s.kalanKm)} geçti` : `${kmYaz(s.kalanKm)} kaldı`);
  if (s.hedefTarih) {
    if (s.hedefTarih < bugun) p.push(`süresi ${gunFarki(s.hedefTarih, bugun)} gün önce doldu`);
    else if (s.kalanKm === null || s.tahminiTarih === s.hedefTarih) p.push(`son tarih ${trTarih(s.hedefTarih)}`);
  }
  if (s.tahminiTarih && s.tahminiTarih !== s.hedefTarih && s.kalanKm !== null && s.kalanKm > 0) p.push(`tahminen ${trTarih(s.tahminiTarih)}`);
  return p.join(", ") || (s.durum === "gecti" ? "zamanı geçti" : "yaklaşıyor");
}
