"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ClipboardList, EyeOff, FileText, Paperclip, RefreshCw, Search, Sparkles, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Box, Empty, PageHeader, Tag, selectClass } from "@/components/belgeler/ui";
import { cn } from "@/lib/utils";
import type { Liste, Mesaj, MesajDetay } from "@/lib/posta/depo";
import { boyutYaz, usePosta, zaman, type PostaAnlik } from "./veri";

type Filtre = "acik" | "yapilacak" | "tamam" | "hepsi";
const FILTRELER: { kod: Filtre; ad: string }[] = [
  { kod: "acik", ad: "Açık" },
  { kod: "yapilacak", ad: "Yapılacak" },
  { kod: "tamam", ad: "Tamamlanan" },
  { kod: "hepsi", ad: "Tümü" },
];

const DURUM_AD: Record<string, string> = { yeni: "Yeni", goruldu: "Görüldü", yapilacak: "Yapılacak", tamam: "Tamamlandı", onemsiz: "Önemli değil" };

function OnemTag({ onem }: { onem: number }) {
  if (onem >= 3) return <Tag tone="red">Acil</Tag>;
  if (onem === 2) return <Tag tone="amber">Önemli</Tag>;
  if (onem === 1) return <Tag>Düşük</Tag>;
  return <Tag>Önemsiz</Tag>;
}

function filtreUy(m: Mesaj, f: Filtre, liste: Liste) {
  if (liste === "diger" || f === "hepsi") return true;
  if (f === "acik") return m.durum === "yeni" || m.durum === "goruldu" || m.durum === "yapilacak";
  return m.durum === f;
}

export function PostaListesi({ liste }: { liste: Liste }) {
  const { data, hata, busy, op, reload } = usePosta(liste);
  // Telegram bağlantısı: /posta?m=<id> o postayı açar. (Sayfa veri gelmeden çizilmediği için
  // sunucu/istemci farkı oluşmaz.)
  const [secili, setSecili] = useState<number | null>(() => (typeof window === "undefined" ? null : Number(new URLSearchParams(window.location.search).get("m")) || null));
  const [filtre, setFiltre] = useState<Filtre>(() => (secili ? "hepsi" : "acik"));
  const [hesap, setHesap] = useState("");
  const [ara, setAra] = useState("");

  const gorunen = useMemo(() => {
    if (!data) return [];
    const a = ara.trim().toLocaleLowerCase("tr");
    return data.mesajlar.filter(
      (m) =>
        filtreUy(m, filtre, liste) &&
        (!hesap || String(m.hesap_id) === hesap) &&
        (!a || `${m.gonderen_ad} ${m.gonderen_adres} ${m.konu} ${m.ozet}`.toLocaleLowerCase("tr").includes(a))
    );
  }, [data, filtre, hesap, ara, liste]);

  if (!data) return <Empty>{hata ?? "Yükleniyor…"}</Empty>;
  const hesapMap = new Map(data.hesaplar.map((h) => [h.id, h]));

  async function kontrol() {
    const r = (await op("kontrol")) as (PostaAnlik & { suruyor?: boolean; kontrol?: { hesaplar: { eklenen: number; hata: string | null }[]; yz: { degerlendirilen: number } } }) | null;
    if (r?.suruyor) toast.info("Kontrol sürüyor; postalar birkaç dakika içinde listeye düşer.");
    if (!r?.kontrol) return;
    const yeni = r.kontrol.hesaplar.reduce((t, h) => t + h.eklenen, 0);
    const hatali = r.kontrol.hesaplar.filter((h) => h.hata).length;
    if (hatali) toast.warning(`${yeni} yeni posta okundu; ${hatali} hesaba bağlanılamadı (Posta Hesapları'na bakın).`);
    else toast.success(`${yeni} yeni posta okundu, ${r.kontrol.yz.degerlendirilen} posta değerlendirildi.`);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={liste === "onemli" ? "Önemli Postalar" : "Diğer Postalar"}
        description={
          liste === "onemli"
            ? "Patronun bütün posta hesaplarından, kurallara ve yapay zekâya göre önemli sayılan postalar. Postalar 5 dakikada bir kontrol edilir."
            : "Önemsiz ya da düşük önemli sayılan postalar (son 14 gün). Yanlış elenen olursa “Önemli say” deyin ya da göndereni kurala ekleyin."
        }
        action={
          <Button variant="outline" disabled={busy || data.hesaplar.length === 0} onClick={kontrol}>
            <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
            Şimdi kontrol et
          </Button>
        }
      />

      <Uyarilar data={data} />

      {liste === "onemli" && (data.sayilar.acil > 0 || data.sayilar.yeni > 0 || data.sayilar.yapilacak > 0) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {data.sayilar.acil > 0 && <Tag tone="red">{data.sayilar.acil} acil</Tag>}
          {data.sayilar.yeni > 0 && <Tag tone="blue">{data.sayilar.yeni} yeni</Tag>}
          {data.sayilar.yapilacak > 0 && <Tag tone="amber">{data.sayilar.yapilacak} yapılacak</Tag>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {liste === "onemli" && (
          <div className="flex rounded-lg border p-0.5">
            {FILTRELER.map((f) => (
              <button
                key={f.kod}
                type="button"
                onClick={() => setFiltre(f.kod)}
                className={cn("rounded-md px-3 py-1 text-sm", filtre === f.kod ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
              >
                {f.ad}
              </button>
            ))}
          </div>
        )}
        {data.hesaplar.length > 1 && (
          <select className={cn(selectClass, "w-auto")} value={hesap} onChange={(e) => setHesap(e.target.value)}>
            <option value="">Bütün hesaplar</option>
            {data.hesaplar.map((h) => (
              <option key={h.id} value={h.id}>
                {h.ad}
              </option>
            ))}
          </select>
        )}
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Gönderen, konu, özet ara" value={ara} onChange={(e) => setAra(e.target.value)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Box className="max-h-[calc(100vh-17rem)] overflow-y-auto p-0">
          {gorunen.length === 0 ? (
            <Empty>{data.hesaplar.length === 0 ? "Henüz posta hesabı bağlanmadı." : "Bu görünümde posta yok."}</Empty>
          ) : (
            <ul className="divide-y">
              {gorunen.map((m) => {
                const h = hesapMap.get(m.hesap_id);
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setSecili(m.id)}
                      className={cn("block w-full px-4 py-3 text-left transition-colors hover:bg-muted/60", secili === m.id && "bg-muted")}
                    >
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: h?.renk }} />
                        <span className="truncate">{h?.ad ?? "Silinmiş hesap"}</span>
                        <span className="ml-auto whitespace-nowrap">{zaman(m.tarih)}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className={cn("truncate text-sm", m.durum === "yeni" ? "font-semibold" : "font-medium")}>{m.gonderen_ad || m.gonderen_adres}</span>
                        {m.ekler.length > 0 && <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                        <span className="ml-auto flex shrink-0 gap-1">
                          {m.yz_durum === "bekliyor" ? <Tag tone="blue">Değerlendiriliyor</Tag> : <OnemTag onem={m.onem} />}
                          {liste === "onemli" && m.durum !== "yeni" && m.durum !== "goruldu" && <Tag>{DURUM_AD[m.durum]}</Tag>}
                        </span>
                      </div>
                      <p className="truncate text-sm">{m.konu || "(konu yok)"}</p>
                      {(m.ozet || m.neden) && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{m.ozet || m.neden}</p>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Box>

        <div className="min-w-0">
          {secili ? (
            <PostaDetay
              key={secili}
              id={secili}
              liste={liste}
              hesap={hesapMap.get(data.mesajlar.find((m) => m.id === secili)?.hesap_id ?? -1)?.ad}
              busy={busy}
              op={op}
              onGoruldu={() => void reload()}
              onKapat={() => setSecili(null)}
            />
          ) : (
            <Box className="hidden lg:block">
              <Empty>Okumak için soldan bir posta seçin.</Empty>
            </Box>
          )}
        </div>
      </div>
    </div>
  );
}

function Uyarilar({ data }: { data: PostaAnlik }) {
  const hatali = data.hesaplar.filter((h) => h.etkin && h.son_hata);
  const items: { metin: string; link?: string }[] = [];
  if (data.hesaplar.length === 0) items.push({ metin: "Henüz posta hesabı bağlanmadı.", link: "/posta/hesaplar" });
  for (const h of hatali) items.push({ metin: `${h.ad}: ${h.son_hata}`, link: "/posta/hesaplar" });
  if (!data.gemini && data.hesaplar.length > 0) items.push({ metin: "Yapay zekâ (Gemini) anahtarı tanımlı değil; yalnız kurallar uygulanıyor, özet çıkarılmıyor." });
  if (data.yzSinir) items.push({ metin: `${data.yzSinir}. Bugün kalan postalara yalnız kurallar uygulanıyor; “Diğer Postalar”a göz atın. Sınır Ayarlar’dan değiştirilebilir.` });
  else if (data.sonTur?.hata) items.push({ metin: `Son kontrol: ${data.sonTur.hata}` });
  return (
    <div className="space-y-2">
      {items.map((u, i) => (
        <div key={i} className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{u.metin}</span>
          {u.link && (
            <Link href={u.link} className="shrink-0 underline">
              Hesaplara git
            </Link>
          )}
        </div>
      ))}
      {data.sonTur && (
        <p className="text-xs text-muted-foreground">
          Son kontrol: {zaman(data.sonTur.at)}
          {data.sayilar.bekleyen > 0 && ` · ${data.sayilar.bekleyen} posta değerlendirilmeyi bekliyor`}
        </p>
      )}
    </div>
  );
}

type Op = ReturnType<typeof usePosta>["op"];

function PostaDetay({
  id,
  liste,
  hesap,
  busy,
  op,
  onGoruldu,
  onKapat,
}: {
  id: number;
  liste: Liste;
  hesap?: string;
  busy: boolean;
  op: Op;
  onGoruldu: () => void;
  onKapat: () => void;
}) {
  const [m, setM] = useState<MesajDetay | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    fetch(`/api/posta/mesaj/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw new Error(b.error);
        if (iptal) return;
        setM(b);
        // Sunucu yeni postayı "görüldü" yaptıysa listedeki sayılar da güncellensin.
        if (b.durum === "goruldu" && b.onem >= 2) onGoruldu();
      })
      .catch((e) => !iptal && setHata(e instanceof Error ? e.message : "Okunamadı."));
    return () => {
      iptal = true;
    };
    // Yalnız posta değişince yüklenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (hata) return <Box><Empty>{hata}</Empty></Box>;
  if (!m) return <Box><Empty>Yükleniyor…</Empty></Box>;

  async function durum(d: string, mesaj: string) {
    const r = await op("durum", { id, durum: d }, mesaj);
    if (r) setM((x) => (x ? { ...x, durum: d } : x));
  }

  async function kural(etki: "acil" | "onemli" | "yoksay") {
    const adres = m!.gonderen_adres;
    if (!adres) return;
    const ad = etki === "yoksay" ? "yoksayılsın" : etki === "acil" ? "hep acil sayılsın" : "hep önemli sayılsın";
    if (!window.confirm(`${adres} adresinden gelen postalar bundan sonra ${ad} mı?`)) return;
    await op("kural", { tur: "gonderen", deger: adres, etki }, "Kural eklendi; yeni gelen postalara uygulanacak.");
  }

  return (
    <Box className="space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-snug">{m.konu || "(konu yok)"}</h3>
          <p className="mt-1 text-sm">
            <b>{m.gonderen_ad || m.gonderen_adres}</b> {m.gonderen_ad && <span className="text-muted-foreground">&lt;{m.gonderen_adres}&gt;</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            {hesap ?? ""} · {new Date(m.tarih).toLocaleString("tr-TR")}
            {m.alici && ` · Alıcı: ${m.alici}`}
          </p>
        </div>
        <div className="flex gap-1">
          {m.yz_durum === "bekliyor" ? <Tag tone="blue">Değerlendiriliyor</Tag> : <OnemTag onem={m.onem} />}
          {(liste === "onemli" || m.durum === "onemsiz") && <Tag>{DURUM_AD[m.durum] ?? m.durum}</Tag>}
        </div>
        <Button variant="ghost" size="sm" className="lg:hidden" onClick={onKapat}>
          Kapat
        </Button>
      </div>

      {(m.ozet || m.yapilacak || m.neden) && (
        <div className="space-y-1.5 rounded-lg bg-muted/60 p-3 text-sm">
          {m.ozet && (
            <p className="flex gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>{m.ozet}</span>
            </p>
          )}
          {m.yapilacak && <p className="font-medium">👉 {m.yapilacak}</p>}
          {m.neden && <p className="text-xs text-muted-foreground">Neden: {m.neden}</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {liste === "onemli" ? (
          <>
            {m.durum !== "yapilacak" && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => durum("yapilacak", "Yapılacaklara eklendi.")}>
                <ClipboardList className="h-4 w-4" /> Yapılacak
              </Button>
            )}
            {m.durum !== "tamam" && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => durum("tamam", "Tamamlandı.")}>
                <CheckCircle2 className="h-4 w-4" /> Tamamlandı
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => durum("onemsiz", "Diğer postalara taşındı.")}>
              <EyeOff className="h-4 w-4" /> Önemli değil
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              const r = await op("onemliSay", { id }, "Önemli postalara eklendi.");
              if (r) onKapat();
            }}
          >
            <Star className="h-4 w-4" /> Önemli say
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          disabled={busy}
          onClick={async () => {
            if (!window.confirm("Posta yalnız portaldan silinsin mi? (Posta kutusundaki asıl postaya dokunulmaz.)")) return;
            const r = await op("sil", { id }, "Portaldan silindi.");
            if (r) onKapat();
          }}
        >
          <Trash2 className="h-4 w-4" /> Portaldan sil
        </Button>
      </div>

      {m.gonderen_adres && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>Bu gönderen:</span>
          <button type="button" disabled={busy} className="rounded-full border px-2 py-0.5 hover:bg-muted" onClick={() => kural("acil")}>
            hep acil
          </button>
          <button type="button" disabled={busy} className="rounded-full border px-2 py-0.5 hover:bg-muted" onClick={() => kural("onemli")}>
            hep önemli
          </button>
          <button type="button" disabled={busy} className="rounded-full border px-2 py-0.5 hover:bg-muted" onClick={() => kural("yoksay")}>
            yoksay
          </button>
        </div>
      )}

      {m.ekler.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Ekler</p>
          {m.ekler.map((e, i) => (
            <a
              key={i}
              href={`/api/posta/ek?mesaj=${m.id}&i=${i}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
            >
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{e.ad}</span>
              <span className="text-xs text-muted-foreground">{boyutYaz(e.boyut)}</span>
            </a>
          ))}
          <p className="text-xs text-muted-foreground">Ekler açılınca posta kutusundan okunur; birkaç saniye sürebilir.</p>
        </div>
      )}

      <div className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border p-3 text-sm leading-relaxed">{m.metin || "(metin yok)"}</div>
    </Box>
  );
}
