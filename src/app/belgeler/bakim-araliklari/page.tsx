"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Box, Loading, PageHeader, useBelgeler, type Snapshot } from "@/components/belgeler/ui";
import { BAKIM_ISLERI, SINIFLAR, SINIF_AD, VARSAYILAN_ARALIKLAR, YAKLASMA_KM, type AralikTablosu, type Sinif } from "@/lib/bakim-turleri";

type Hucre = { km: string; ay: string };
type Form = Record<Sinif, Record<string, Hucre>>;

function formOf(t: AralikTablosu): Form {
  const out = {} as Form;
  for (const s of SINIFLAR) {
    out[s] = {};
    for (const { kod } of BAKIM_ISLERI) {
      const a = t[s][kod];
      out[s][kod] = { km: a?.km ? String(a.km) : "", ay: a?.ay ? String(a.ay) : "" };
    }
  }
  return out;
}

export default function BakimAraliklariPage() {
  const { data, failed, busy, op } = useBelgeler();
  if (!data) return <Loading failed={failed} />;
  return <Tablo key={JSON.stringify(data.bakimAraliklari)} data={data} busy={busy} op={op} />;
}

function Tablo({ data, busy, op }: { data: Snapshot; busy: boolean; op: ReturnType<typeof useBelgeler>["op"] }) {
  const [form, setForm] = useState<Form>(() => formOf(data.bakimAraliklari));
  const ilk = JSON.stringify(formOf(data.bakimAraliklari));
  const degisti = JSON.stringify(form) !== ilk;
  const varsayilanda = JSON.stringify(formOf(data.bakimAraliklari)) === JSON.stringify(formOf(VARSAYILAN_ARALIKLAR));
  const aracSayisi = (s: Sinif) => data.araclar.filter((a) => a.sinif === s).length;

  function degis(s: Sinif, kod: string, alan: "km" | "ay", v: string) {
    setForm((p) => ({ ...p, [s]: { ...p[s], [kod]: { ...p[s][kod], [alan]: v.replace(/[^\d]/g, "") } } }));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bakım Aralıkları"
        description="Araç sınıflarına göre varsayılan bakım aralıkları. “Hangisi önce dolarsa”: km ya da süre. Km ve ay ikisi de boşsa iş o sınıfta takip edilmez. Tek bir araç için farklı değer, aracın Bakım sekmesindeki “Bu aracın aralıkları”ndan girilir."
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={busy || varsayilanda}
              onClick={() => {
                if (window.confirm("Bütün sınıflar ilk varsayılan aralıklara dönsün mü? Araçlara özel girilen değerler etkilenmez."))
                  void op("bakimAraliklari", { varsayilan: true }, "Varsayılanlara dönüldü.");
              }}
            >
              Varsayılanlara dön
            </Button>
            <Button disabled={busy || !degisti} onClick={() => void op("bakimAraliklari", { araliklar: form }, "Aralıklar kaydedildi.")}>
              Kaydet
            </Button>
          </div>
        }
      />

      <Box className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium" rowSpan={2}>
                İş
              </th>
              {SINIFLAR.map((s) => (
                <th key={s} className="border-l px-3 pt-2 font-medium" colSpan={2}>
                  {SINIF_AD[s]} <span className="font-normal">({aracSayisi(s)} araç)</span>
                </th>
              ))}
            </tr>
            <tr>
              {SINIFLAR.map((s) => [
                <th key={`${s}-km`} className="border-l px-3 pb-2 font-normal">
                  km
                </th>,
                <th key={`${s}-ay`} className="px-3 pb-2 font-normal">
                  ay
                </th>,
              ])}
            </tr>
          </thead>
          <tbody className="divide-y">
            {BAKIM_ISLERI.map(({ kod, ad }) => (
              <tr key={kod}>
                <td className="whitespace-nowrap px-3 py-1.5 font-medium">{ad}</td>
                {SINIFLAR.map((s) => [
                  <td key={`${s}-km`} className="border-l px-2 py-1.5">
                    <Input className="w-24" inputMode="numeric" placeholder="—" value={form[s][kod].km} onChange={(e) => degis(s, kod, "km", e.target.value)} />
                  </td>,
                  <td key={`${s}-ay`} className="px-2 py-1.5">
                    <Input className="w-16" inputMode="numeric" placeholder="—" value={form[s][kod].ay} onChange={(e) => degis(s, kod, "ay", e.target.value)} />
                  </td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </Box>

      <p className="text-sm text-muted-foreground">
        Değerler üretici değil, sektörde yaygın temkinli değerlerdir; servis kitapçığı bulununca güncelleyin. Kalan km{" "}
        {SINIFLAR.map((s) => `${SINIF_AD[s].toLocaleLowerCase("tr")} için ${YAKLASMA_KM[s].toLocaleString("tr-TR")}`).join(", ")} km’nin ya da kalan süre 30 günün
        altına inince bakım “yaklaşıyor” olur.
      </p>
    </div>
  );
}
