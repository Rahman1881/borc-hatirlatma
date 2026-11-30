"use client";

import { useEffect, useState } from "react";
import { Fuel, Gauge, Paperclip, Pencil, Plus, Settings2, Trash2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { tarihYaz } from "@/lib/belge-turleri";
import {
  BAKIM_ISLERI,
  ISLER_AD,
  SINIF_AD,
  bakimDurumYazi,
  kmYaz,
  temizAralik,
  type Aralik,
  type AracAraliklari,
  type PlanDurum,
  type PlanSatir,
} from "@/lib/bakim-turleri";
import type { AracVeri, Bakim } from "@/lib/arac-bakim";
import type { Varlik } from "@/lib/belgeler";
import { BakimForm } from "./bakim-form";
import { BelgeListe } from "./belge-liste";
import { DurumTag, Empty, Field, Modal, Tag, durumOf, type Snapshot, type useBelgeler } from "./ui";

type Op = ReturnType<typeof useBelgeler>["op"];
type Sekme = "ozet" | "bakim" | "belgeler" | "yakit";

const para = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DURUM_TON: Record<PlanDurum, "red" | "amber" | "green" | "muted"> = { gecti: "red", yakin: "amber", iyi: "green", kayit_yok: "muted" };
const DURUM_AD: Record<PlanDurum, string> = { gecti: "Zamanı geçti", yakin: "Yaklaşıyor", iyi: "Zamanı var", kayit_yok: "Kayıt yok" };

export function aralikYaz(a: Aralik | null | undefined): string {
  if (!a) return "takip edilmez";
  const p = [a.km && kmYaz(a.km), a.ay && (a.ay % 12 === 0 ? `${a.ay / 12} yıl` : `${a.ay} ay`)].filter(Boolean);
  return p.join(" / ");
}

export function bakimOzeti(v: AracVeri | undefined) {
  const plan = v?.plan ?? [];
  return { gecti: plan.filter((s) => s.durum === "gecti").length, yakin: plan.filter((s) => s.durum === "yakin").length };
}

export function AracDetay({ data, arac, op, reload }: { data: Snapshot; arac: Varlik; op: Op; reload: () => Promise<void> }) {
  const [sekme, setSekme] = useState<Sekme>("ozet");
  const [bakimForm, setBakimForm] = useState<{ bakim?: Bakim } | null>(null);
  const [kmForm, setKmForm] = useState(false);
  const [aralikForm, setAralikForm] = useState(false);
  const veri = data.araclar.find((a) => a.varlik_id === arac.id);
  if (!veri) return <Empty>Araç bilgisi okunamadı. Sayfayı yenileyin.</Empty>;

  const belgeler = data.belgeler.filter((b) => b.varlik_id === arac.id);
  const belgeIlgi = belgeler.filter((b) => b.durum === "gecerli" && ["gecti", "yakin"].includes(durumOf(b, data.bugun).kod));
  const takipli = veri.plan.map((s) => s.kod);
  const sekmeler: { id: Sekme; ad: string; rozet?: number }[] = [
    { id: "ozet", ad: "Özet" },
    { id: "bakim", ad: "Bakım", rozet: bakimOzeti(veri).gecti + bakimOzeti(veri).yakin },
    { id: "belgeler", ad: "Belgeler", rozet: belgeIlgi.length },
    { id: "yakit", ad: "Yakıt" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 border-b">
        {sekmeler.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={sekme === s.id}
            onClick={() => setSekme(s.id)}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors",
              sekme === s.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {s.ad}
            {!!s.rozet && <span className="rounded-full bg-amber-500/20 px-1.5 text-xs text-amber-700 dark:text-amber-400">{s.rozet}</span>}
          </button>
        ))}
      </div>

      {sekme === "ozet" && (
        <div className="space-y-4">
          <KmKart veri={veri} onKm={() => setKmForm(true)} />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-lg border p-4">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-2 font-medium">
                  <Wrench className="h-4 w-4" /> Sıradaki bakımlar
                </h4>
                <Button size="sm" variant="outline" onClick={() => setBakimForm({})}>
                  <Plus className="h-3.5 w-3.5" /> Bakım ekle
                </Button>
              </div>
              <PlanKisa plan={veri.plan} bugun={data.bugun} onTumu={() => setSekme("bakim")} />
            </div>
            <div className="space-y-2 rounded-lg border p-4">
              <h4 className="font-medium">Belgeler</h4>
              {belgeler.filter((b) => b.durum === "gecerli").length === 0 ? (
                <p className="text-sm text-muted-foreground">Belge eklenmemiş.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {belgeler
                    .filter((b) => b.durum === "gecerli")
                    .map((b) => (
                      <li key={b.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{b.tur}</span>
                        <DurumTag durum={durumOf(b, data.bugun)} />
                      </li>
                    ))}
                </ul>
              )}
              <div className="border-t pt-2 text-sm text-muted-foreground">
                Son 1 yılda bakım harcaması: <span className="font-medium text-foreground">{para(veri.yillikTutar)} TL</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {sekme === "bakim" && (
        <div className="space-y-5">
          <KmKart veri={veri} onKm={() => setKmForm(true)} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Sınıf: <span className="font-medium text-foreground">{SINIF_AD[veri.sinif]}</span>. Aralıklar “hangisi önce dolarsa”: km ya da süre.
            </p>
            <div className="flex gap-1">
              <Button size="sm" variant="outline" onClick={() => setAralikForm(true)}>
                <Settings2 className="h-3.5 w-3.5" /> Bu aracın aralıkları
              </Button>
              <Button size="sm" onClick={() => setBakimForm({})}>
                <Plus className="h-4 w-4" /> Bakım ekle
              </Button>
            </div>
          </div>
          <PlanTablo plan={veri.plan} bugun={data.bugun} />
          <BakimGecmisi veri={veri} op={op} onDuzenle={(b) => setBakimForm({ bakim: b })} />
          <KmGecmisi veri={veri} op={op} />
        </div>
      )}

      {sekme === "belgeler" && (
        <BelgeListe data={data} belgeler={belgeler} op={op} reload={reload} yeni={{ kapsam: "arac", varlikId: arac.id }} bos="Bu araca henüz belge eklenmemiş." />
      )}

      {sekme === "yakit" && <YakitSekmesi varlikId={arac.id} />}

      {bakimForm && (
        <BakimForm varlikId={arac.id} plaka={arac.ad} bakim={bakimForm.bakim} takipli={takipli} op={op} reload={reload} onClose={() => setBakimForm(null)} />
      )}
      {kmForm && <KmForm arac={arac} veri={veri} op={op} onClose={() => setKmForm(false)} />}
      {aralikForm && <AralikForm arac={arac} veri={veri} tablo={data.bakimAraliklari} op={op} onClose={() => setAralikForm(false)} />}
    </div>
  );
}

function KmKart({ veri, onKm }: { veri: AracVeri; onKm: () => void }) {
  const k = veri.km;
  const tahmini = k.tahminiBugun !== null && k.sonKm !== null && k.tahminiBugun !== k.sonKm;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-4">
      <div className="flex items-start gap-3">
        <Gauge className="mt-0.5 h-5 w-5 text-muted-foreground" />
        <div>
          {k.sonKm === null ? (
            <>
              <div className="font-medium">Kilometre girilmemiş</div>
              <div className="text-sm text-muted-foreground">Tahmin için aracın güncel kilometresini girin.</div>
            </>
          ) : (
            <>
              <div className="text-xl font-semibold tabular-nums">
                {kmYaz(tahmini ? k.tahminiBugun : k.sonKm)}
                {tahmini && <span className="ml-2 text-sm font-normal text-muted-foreground">bugün için tahmini</span>}
              </div>
              <div className="text-sm text-muted-foreground">
                Son girilen {kmYaz(k.sonKm)} · {tarihYaz(k.sonTarih)}
                {k.gunlukKm ? (
                  <>
                    {" "}
                    · ortalama günde ~{Math.round(k.gunlukKm).toLocaleString("tr-TR")} km ({k.ortalamaKaynak === "olcum" ? "kayıtlardan" : "elle girilen aylık km"})
                  </>
                ) : (
                  " · ortalama için en az 2 hafta arayla iki km kaydı gerekir"
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <Button size="sm" variant="outline" onClick={onKm}>
        <Gauge className="h-3.5 w-3.5" /> Km gir
      </Button>
    </div>
  );
}

function PlanKisa({ plan, bugun, onTumu }: { plan: PlanSatir[]; bugun: string; onTumu: () => void }) {
  const kayitli = plan.filter((s) => s.durum !== "kayit_yok");
  const kayitsiz = plan.length - kayitli.length;
  return (
    <div className="space-y-1.5 text-sm">
      {kayitli.length === 0 ? (
        <p className="text-muted-foreground">Henüz bakım kaydı yok. Son yapılan değişimleri girince sıradakiler burada görünür.</p>
      ) : (
        kayitli.slice(0, 5).map((s) => (
          <div key={s.kod} className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate">{s.ad}</div>
              <div className="text-xs text-muted-foreground">{bakimDurumYazi(s, bugun)}</div>
            </div>
            <Tag tone={DURUM_TON[s.durum]}>{DURUM_AD[s.durum]}</Tag>
          </div>
        ))
      )}
      {(kayitli.length > 5 || kayitsiz > 0) && (
        <button type="button" onClick={onTumu} className="text-primary hover:underline">
          {kayitsiz > 0 ? `${kayitsiz} işin kaydı yok · tümünü gör` : "Tümünü gör"}
        </button>
      )}
    </div>
  );
}

function PlanTablo({ plan, bugun }: { plan: PlanSatir[]; bugun: string }) {
  if (plan.length === 0) return <Empty>Bu araç için takip edilen bakım işi yok. “Bu aracın aralıkları”ndan açabilirsiniz.</Empty>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">İş</th>
            <th className="px-3 py-2 font-medium">Aralık</th>
            <th className="px-3 py-2 font-medium">Son yapılan</th>
            <th className="px-3 py-2 font-medium">Sonraki</th>
            <th className="px-3 py-2 font-medium">Durum</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {plan.map((s) => (
            <tr key={s.kod}>
              <td className="px-3 py-2.5 font-medium">{s.ad}</td>
              <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{aralikYaz(s.aralik)}</td>
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                {s.son ? (
                  <>
                    {tarihYaz(s.son.tarih)}
                    {s.son.km && <div className="text-xs text-muted-foreground">{kmYaz(s.son.km)}</div>}
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-3 py-2.5 tabular-nums">
                {s.son ? (
                  <>
                    {[s.hedefKm && kmYaz(s.hedefKm), s.hedefTarih && `en geç ${tarihYaz(s.hedefTarih)}`].filter(Boolean).join(" · ") || "—"}
                    <div className="text-xs text-muted-foreground">{bakimDurumYazi(s, bugun)}</div>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">Son değişimi girin</span>
                )}
              </td>
              <td className="px-3 py-2.5">
                <Tag tone={DURUM_TON[s.durum]}>{DURUM_AD[s.durum]}</Tag>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BakimGecmisi({ veri, op, onDuzenle }: { veri: AracVeri; op: Op; onDuzenle: (b: Bakim) => void }) {
  return (
    <div className="space-y-2">
      <h4 className="font-medium">Bakım geçmişi</h4>
      {veri.bakimlar.length === 0 ? (
        <p className="text-sm text-muted-foreground">Kayıt yok.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Tarih</th>
                <th className="px-3 py-2 font-medium">Km</th>
                <th className="px-3 py-2 font-medium">Yapılanlar</th>
                <th className="px-3 py-2 text-right font-medium">Tutar</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {veri.bakimlar.map((b) => (
                <tr key={b.id}>
                  <td className="whitespace-nowrap px-3 py-2.5 align-top tabular-nums">{tarihYaz(b.tarih)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 align-top tabular-nums">{kmYaz(b.km)}</td>
                  <td className="px-3 py-2.5 align-top">
                    <div>{[...b.isler.map((k) => ISLER_AD[k]), b.diger].filter(Boolean).join(", ")}</div>
                    {(b.yer || b.notlar) && <div className="max-w-md text-xs text-muted-foreground">{[b.yer, b.notlar].filter(Boolean).join(" · ")}</div>}
                    {b.dosyalar.map((d) => (
                      <a
                        key={d.id}
                        href={`/api/belgeler/bakim-dosya/${d.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mr-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        <Paperclip className="h-3 w-3" />
                        {d.ad}
                      </a>
                    ))}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right align-top tabular-nums">{b.tutar !== null ? `${para(b.tutar)} TL` : "—"}</td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="flex justify-end gap-1">
                      <Button size="icon-sm" variant="ghost" title="Düzenle" aria-label="Düzenle" onClick={() => onDuzenle(b)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        title="Sil"
                        aria-label="Sil"
                        onClick={() => {
                          if (window.confirm(`${tarihYaz(b.tarih)} tarihli bakım kaydı ve dosyaları silinsin mi?`)) void op("bakimSil", { id: b.id }, "Bakım silindi.");
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function KmGecmisi({ veri, op }: { veri: AracVeri; op: Op }) {
  const [acik, setAcik] = useState(false);
  if (veri.kmler.length === 0) return null;
  return (
    <div className="space-y-2">
      <button type="button" className="text-sm text-primary hover:underline" onClick={() => setAcik(!acik)}>
        {acik ? "Km kayıtlarını gizle" : `Km kayıtlarını göster (${veri.kmler.length})`}
      </button>
      {acik && (
        <ul className="divide-y rounded-lg border text-sm">
          {veri.kmler.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="tabular-nums">
                {tarihYaz(k.tarih)} · <span className="font-medium">{kmYaz(k.km)}</span>
                {k.notlar && <span className="text-muted-foreground"> · {k.notlar}</span>}
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                title="Sil"
                aria-label="Sil"
                onClick={() => {
                  if (window.confirm(`${tarihYaz(k.tarih)} tarihli ${kmYaz(k.km)} kaydı silinsin mi?`)) void op("kmSil", { id: k.id }, "Km kaydı silindi.");
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function bugunIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function KmForm({ arac, veri, op, onClose }: { arac: Varlik; veri: AracVeri; op: Op; onClose: () => void }) {
  const [tarih, setTarih] = useState(bugunIso());
  const [km, setKm] = useState("");
  const [notlar, setNotlar] = useState("");
  const [aylik, setAylik] = useState(veri.aylik_km ? String(veri.aylik_km) : "");

  async function kaydet() {
    if (km.trim()) {
      const r = await op("km", { varlik_id: arac.id, tarih, km: km.replace(/[.\s]/g, ""), notlar }, "Km kaydedildi.");
      if (!r) return;
    }
    if ((aylik || "") !== (veri.aylik_km ? String(veri.aylik_km) : "")) {
      const r = await op("aracAyar", { id: arac.id, aylik_km: aylik.replace(/[.\s]/g, "") || null }, "Aylık km kaydedildi.");
      if (!r) return;
    }
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={`${arac.ad} · Kilometre`} description="Göstergedeki kilometreyi girin. Ayda bir girmek tahminin tutması için yeterli.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tarih">
          <Input type="date" value={tarih} max={bugunIso()} onChange={(e) => setTarih(e.target.value)} />
        </Field>
        <Field label="Kilometre" hint={veri.km.sonKm ? `Son girilen: ${kmYaz(veri.km.sonKm)}` : undefined}>
          <Input autoFocus inputMode="numeric" value={km} placeholder="ör. 251500" onChange={(e) => setKm(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
        <Field label="Not" className="sm:col-span-2">
          <Input value={notlar} maxLength={300} onChange={(e) => setNotlar(e.target.value)} />
        </Field>
        <Field
          label="Aylık ortalama km (isteğe bağlı)"
          className="sm:col-span-2"
          hint="Kayıtlardan ortalama çıkarılamadığında (tek km kaydı varken) tahmin bununla yapılır. Kayıtlar yeterli olunca kayıtlardaki ortalama kullanılır."
        >
          <Input inputMode="numeric" value={aylik} placeholder="ör. 4000" onChange={(e) => setAylik(e.target.value.replace(/[^\d]/g, ""))} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button onClick={kaydet}>Kaydet</Button>
      </div>
    </Modal>
  );
}

// Bu araca özel aralıklar: boş bırakılan iş sınıf varsayılanını kullanır.
function AralikForm({
  arac,
  veri,
  tablo,
  op,
  onClose,
}: {
  arac: Varlik;
  veri: AracVeri;
  tablo: Snapshot["bakimAraliklari"];
  op: Op;
  onClose: () => void;
}) {
  type Satir = { mod: "varsayilan" | "ozel" | "kapali"; km: string; ay: string };
  const [satirlar, setSatirlar] = useState<Record<string, Satir>>(() =>
    Object.fromEntries(
      BAKIM_ISLERI.map(({ kod }) => {
        const o = veri.bakim_ayar[kod];
        const v = tablo[veri.sinif][kod];
        if (o && "kapali" in o) return [kod, { mod: "kapali", km: "", ay: "" }];
        if (o) return [kod, { mod: "ozel", km: o.km ? String(o.km) : "", ay: o.ay ? String(o.ay) : "" }];
        return [kod, { mod: "varsayilan", km: v?.km ? String(v.km) : "", ay: v?.ay ? String(v.ay) : "" }];
      })
    )
  );

  function degis(kod: string, alan: "km" | "ay", deger: string) {
    setSatirlar((p) => ({ ...p, [kod]: { ...p[kod], mod: "ozel", [alan]: deger.replace(/[^\d]/g, "") } }));
  }

  async function kaydet() {
    const ayar: AracAraliklari = {};
    for (const [kod, s] of Object.entries(satirlar)) {
      if (s.mod === "kapali") ayar[kod] = { kapali: true };
      else if (s.mod === "ozel") {
        const a = temizAralik({ km: s.km, ay: s.ay });
        if (a) ayar[kod] = a;
        else ayar[kod] = { kapali: true };
      }
    }
    const r = await op("aracAyar", { id: arac.id, bakim_ayar: ayar }, "Aralıklar kaydedildi.");
    if (r) onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${arac.ad} · Bakım aralıkları`}
      description={`Değiştirmediğiniz işler ${SINIF_AD[veri.sinif]} sınıfının varsayılanını kullanır (Bakım Aralıkları sayfası). Km ve ay ikisi de boşsa iş takip edilmez.`}
    >
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">İş</th>
              <th className="px-3 py-2 font-medium">Km</th>
              <th className="px-3 py-2 font-medium">Ay</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {BAKIM_ISLERI.map(({ kod, ad }) => {
              const s = satirlar[kod];
              const kapali = s.mod === "kapali";
              const varsayilanYok = s.mod === "varsayilan" && !tablo[veri.sinif][kod];
              return (
                <tr key={kod} className={kapali ? "text-muted-foreground" : undefined}>
                  <td className="px-3 py-1.5">
                    {ad}
                    <div className="text-xs text-muted-foreground">
                      {varsayilanYok
                        ? "bu sınıfta takip edilmez; değer girerseniz bu araç için açılır"
                        : s.mod === "varsayilan"
                          ? "varsayılan"
                          : s.mod === "ozel" ? `bu araca özel · varsayılan: ${aralikYaz(tablo[veri.sinif][kod])}` : "bu araçta takip edilmiyor"}
                    </div>
                  </td>
                  <td className="px-3 py-1.5">
                    <Input className="w-28" inputMode="numeric" disabled={kapali} value={s.km} placeholder="—" onChange={(e) => degis(kod, "km", e.target.value)} />
                  </td>
                  <td className="px-3 py-1.5">
                    <Input className="w-20" inputMode="numeric" disabled={kapali} value={s.ay} placeholder="—" onChange={(e) => degis(kod, "ay", e.target.value)} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-right">
                    {s.mod !== "varsayilan" && (
                      <button
                        type="button"
                        className="mr-3 text-xs text-primary hover:underline"
                        onClick={() => {
                          const v = tablo[veri.sinif][kod];
                          setSatirlar((p) => ({ ...p, [kod]: { mod: "varsayilan", km: v?.km ? String(v.km) : "", ay: v?.ay ? String(v.ay) : "" } }));
                        }}
                      >
                        Varsayılana dön
                      </button>
                    )}
                    {!kapali && !varsayilanYok && (
                      <button
                        type="button"
                        className="text-xs text-muted-foreground hover:underline"
                        onClick={() => setSatirlar((p) => ({ ...p, [kod]: { mod: "kapali", km: "", ay: "" } }))}
                      >
                        Takip etme
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button onClick={kaydet}>Kaydet</Button>
      </div>
    </Modal>
  );
}

type YakitAlim = { id: number; tarih: string; urun: string; hgs: boolean; litre: number; tutar: number; km: number | null; istasyon: string };

function YakitSekmesi({ varlikId }: { varlikId: number }) {
  const [gun, setGun] = useState(90);
  const [sonuc, setSonuc] = useState<{ key: string; alimlar?: YakitAlim[]; hata?: string } | null>(null);
  const key = `${varlikId}-${gun}`;

  useEffect(() => {
    let iptal = false;
    fetch(`/api/belgeler/yakit?varlik=${varlikId}&gun=${gun}`, { cache: "no-store" })
      .then(async (r) => {
        const body = (await r.json()) as { alimlar?: YakitAlim[]; error?: string };
        if (!iptal) setSonuc({ key: `${varlikId}-${gun}`, alimlar: body.alimlar, hata: r.ok ? undefined : body.error || "Veri alınamadı." });
      })
      .catch(() => !iptal && setSonuc({ key: `${varlikId}-${gun}`, hata: "Yakıt Ofisi'ne ulaşılamadı." }));
    return () => {
      iptal = true;
    };
  }, [varlikId, gun]);

  const yukleniyor = !sonuc || sonuc.key !== key;
  const alimlar = !yukleniyor ? (sonuc.alimlar ?? []) : [];
  const yakit = alimlar.filter((a) => !a.hgs);
  const toplamLitre = yakit.reduce((t, a) => t + a.litre, 0);
  const toplamTutar = alimlar.reduce((t, a) => t + a.tutar, 0);
  const aylar = new Map<string, { litre: number; tutar: number; adet: number }>();
  for (const a of alimlar) {
    const ay = a.tarih.slice(0, 7);
    const m = aylar.get(ay) ?? { litre: 0, tutar: 0, adet: 0 };
    m.litre += a.hgs ? 0 : a.litre;
    m.tutar += a.tutar;
    m.adet++;
    aylar.set(ay, m);
  }
  const AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const ayAdi = (k: string) => `${AY[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
  const saat = (t: string) => {
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : t;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Fuel className="h-4 w-4" /> Yakıt Ofisi’nden bu plakayla yapılan alımlar (yalnız okunur).
        </p>
        <div className="flex gap-1">
          {[30, 90, 180, 365].map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={gun === g}
              onClick={() => setGun(g)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                gun === g ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              )}
            >
              {g === 365 ? "1 yıl" : `${g} gün`}
            </button>
          ))}
        </div>
      </div>

      {yukleniyor ? (
        <Empty>Yakıt Ofisi’nden okunuyor…</Empty>
      ) : sonuc.hata ? (
        <Empty>{sonuc.hata}</Empty>
      ) : alimlar.length === 0 ? (
        <Empty>Bu dönemde Yakıt Ofisi’nde bu plakaya ait alım yok. Araç başka yerden yakıt alıyor olabilir.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              { ad: "Alım", deger: String(alimlar.length) },
              { ad: "Yakıt", deger: `${toplamLitre.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} L` },
              { ad: "Tutar", deger: `${para(toplamTutar)} TL` },
            ].map((k) => (
              <div key={k.ad} className="rounded-lg border p-3">
                <div className="text-xs text-muted-foreground">{k.ad}</div>
                <div className="text-lg font-semibold tabular-nums">{k.deger}</div>
              </div>
            ))}
          </div>
          {aylar.size > 1 && (
            <ul className="divide-y rounded-lg border text-sm">
              {[...aylar.entries()].map(([ay, m]) => (
                <li key={ay} className="flex justify-between gap-3 px-3 py-2 tabular-nums">
                  <span>{ayAdi(ay)}</span>
                  <span className="text-muted-foreground">
                    {m.adet} alım · {m.litre.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} L · <span className="text-foreground">{para(m.tutar)} TL</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Tarih</th>
                  <th className="px-3 py-2 font-medium">Ürün</th>
                  <th className="px-3 py-2 text-right font-medium">Litre</th>
                  <th className="px-3 py-2 text-right font-medium">Tutar</th>
                  <th className="px-3 py-2 font-medium">Km</th>
                  <th className="px-3 py-2 font-medium">İstasyon</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {alimlar.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{saat(a.tarih)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{a.urun}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{a.hgs ? "—" : a.litre.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{para(a.tutar)} TL</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{a.km ? kmYaz(a.km) : "—"}</td>
                    <td className="px-3 py-2 text-muted-foreground">{a.istasyon || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
