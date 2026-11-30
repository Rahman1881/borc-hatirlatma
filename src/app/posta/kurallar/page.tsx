"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Box, Empty, Field, PageHeader, Tag, selectClass } from "@/components/belgeler/ui";
import { useAyarlar, type AyarAnlik } from "@/components/posta/veri";
import type { KuralEtki, KuralTur } from "@/lib/posta/siniflandir";

const ETKI_AD: Record<KuralEtki, string> = { acil: "Acil", onemli: "Önemli", yoksay: "Yoksay" };
const ETKI_TON: Record<KuralEtki, "red" | "amber" | "muted"> = { acil: "red", onemli: "amber", yoksay: "muted" };

const ORNEK = `Örnek:
- Bankalardan gelen ödeme, kredi, teminat mektubu yazışmaları
- Vergi dairesi, SGK, EPDK, belediye ve mahkemeden gelen her şey
- Yakıt Ofisi ve diğer dağıtıcıların fiyat, sözleşme ve hesap postaları
- Büyük filo müşterilerinden gelen teklif ve şikâyetler
- Reklam, kampanya ve bültenler önemli değil`;

export default function KurallarPage() {
  const { data, hata, busy, op } = useAyarlar();
  if (!data) return <Empty>{hata ?? "Yükleniyor…"}</Empty>;
  return <Icerik key={data.talimat} data={data} busy={busy} op={op} />;
}

function Icerik({ data, busy, op }: { data: AyarAnlik; busy: boolean; op: ReturnType<typeof useAyarlar>["op"] }) {
  const [talimat, setTalimat] = useState(data.talimat);
  const [tur, setTur] = useState<KuralTur>("gonderen");
  const [deger, setDeger] = useState("");
  const [etki, setEtki] = useState<KuralEtki>("onemli");

  async function ekle() {
    const r = await op("kuralEkle", { tur, deger, etki }, "Kural eklendi.");
    if (r) setDeger("");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Neler Önemli?"
        description="Postanın önemli olup olmadığına önce aşağıdaki kurallar, sonra yapay zekâ karar verir. Yapay zekâ, patronun buraya yazdığı notu okuyarak değerlendirir. Değişiklikler yeni gelen postalara uygulanır."
      />

      <Box className="space-y-3">
        <div>
          <h3 className="font-semibold">Benim için önemli olanlar</h3>
          <p className="text-sm text-muted-foreground">Patron kendi cümleleriyle yazar. Kişi, kurum, konu, tutar sınırı gibi her şey yazılabilir.</p>
        </div>
        <Textarea rows={8} maxLength={data.talimatSiniri} value={talimat} placeholder={ORNEK} onChange={(e) => setTalimat(e.target.value)} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {talimat.length} / {data.talimatSiniri} · Bu not her postada yapay zekâya gider; kısa ve öz yazmak maliyeti düşürür.
          </span>
          <Button disabled={busy || talimat === data.talimat} onClick={() => void op("talimat", { talimat }, "Kaydedildi.")}>
            Kaydet
          </Button>
        </div>
      </Box>

      <Box className="space-y-4">
        <div>
          <h3 className="font-semibold">Kesin kurallar</h3>
          <p className="text-sm text-muted-foreground">
            Yapay zekâya bırakılmayan durumlar. Gönderen kuralı kelime kuralından önce gelir: yoksayılan bir gönderenin postası, içinde aranan kelime geçse de
            yoksayılır.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_9rem_auto] sm:items-end">
          <Field label="Tür">
            <select className={selectClass} value={tur} onChange={(e) => setTur(e.target.value as KuralTur)}>
              <option value="gonderen">Gönderen</option>
              <option value="kelime">Konu / metinde kelime</option>
            </select>
          </Field>
          <Field label={tur === "gonderen" ? "Adres, alan adı ya da ad" : "Kelime / ifade"}>
            <Input value={deger} maxLength={120} onChange={(e) => setDeger(e.target.value)} onKeyDown={(e) => e.key === "Enter" && deger.trim() && void ekle()} />
          </Field>
          <Field label="Etki">
            <select className={selectClass} value={etki} onChange={(e) => setEtki(e.target.value as KuralEtki)}>
              <option value="acil">Acil</option>
              <option value="onemli">Önemli</option>
              <option value="yoksay">Yoksay</option>
            </select>
          </Field>
          <Button disabled={busy || deger.trim().length < 2} onClick={ekle}>
            Ekle
          </Button>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          {tur === "gonderen"
            ? "Örnekler: avukat@ornek.com (tek adres) · gib.gov.tr (o alan adından gelen her şey) · Garanti BBVA (gönderen adında geçen)"
            : "Örnekler: icra, haciz, tebligat, son ödeme — konu ya da metinde geçerse"}
        </p>

        {data.kurallar.length === 0 ? (
          <Empty>Henüz kural yok.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Tür</th>
                  <th className="py-2 pr-3 font-medium">Değer</th>
                  <th className="py-2 pr-3 font-medium">Etki</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.kurallar.map((k) => (
                  <tr key={k.id}>
                    <td className="py-1.5 pr-3 text-muted-foreground">{k.tur === "gonderen" ? "Gönderen" : "Kelime"}</td>
                    <td className="py-1.5 pr-3 font-medium">{k.deger}</td>
                    <td className="py-1.5 pr-3">
                      <Tag tone={ETKI_TON[k.etki]}>{ETKI_AD[k.etki]}</Tag>
                    </td>
                    <td className="py-1.5 text-right">
                      <button type="button" title="Sil" disabled={busy} className="text-muted-foreground hover:text-destructive" onClick={() => void op("kuralSil", { id: k.id }, "Kural silindi.")}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Box>
    </div>
  );
}
