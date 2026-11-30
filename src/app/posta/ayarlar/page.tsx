"use client";

import { useState } from "react";
import { Copy, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Box, Empty, Field, PageHeader, Tag, selectClass } from "@/components/belgeler/ui";
import { useAyarlar, zaman, type AyarAnlik } from "@/components/posta/veri";

type Op = ReturnType<typeof useAyarlar>["op"];

export default function PostaAyarlarPage() {
  const { data, hata, busy, op } = useAyarlar();
  if (!data) return <Empty>{hata ?? "Yükleniyor…"}</Empty>;
  return (
    <div className="space-y-6">
      <PageHeader title="Ayarlar" description="Kimlerin göreceği, acil posta bildirimi, Microsoft bağlantısı ve yapay zekâ." />
      <Yetkililer key={`y-${data.yetkililer.join()}`} data={data} busy={busy} op={op} />
      <Telegram key={`t-${data.telegram.chatId}-${data.telegram.acik}`} data={data} busy={busy} op={op} />
      <Microsoft key={`m-${data.microsoft.clientId}-${data.microsoft.portal}`} data={data} busy={busy} op={op} />
      <YapayZeka key={`z-${data.yz.sinir.posta}-${data.yz.sinir.token}`} data={data} busy={busy} op={op} />
    </div>
  );
}

function Yetkililer({ data, busy, op }: { data: AyarAnlik; busy: boolean; op: Op }) {
  const [liste, setListe] = useState(data.yetkililer);
  const [yeni, setYeni] = useState("");
  const degisti = liste.join() !== data.yetkililer.join();
  return (
    <Box className="space-y-3">
      <div>
        <h3 className="font-semibold">Kimler görebilir?</h3>
        <p className="text-sm text-muted-foreground">
          Yalnız bu e-postalarla portala giriş yapanlar Önemli Postalar’ı açabilir (portala Cloudflare’de girdikleri adres). Siz: <b>{data.ben}</b>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {liste.map((e) => (
          <span key={e} className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm">
            {e}
            {e !== data.ben && (
              <button type="button" title="Çıkar" className="text-muted-foreground hover:text-destructive" onClick={() => setListe((l) => l.filter((x) => x !== e))}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          type="email"
          placeholder="ornek@ozciftcipetrol.com"
          value={yeni}
          onChange={(e) => setYeni(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && yeni.trim()) {
              setListe((l) => [...new Set([...l, yeni.trim().toLowerCase()])]);
              setYeni("");
            }
          }}
        />
        <Button
          variant="outline"
          disabled={!yeni.trim()}
          onClick={() => {
            setListe((l) => [...new Set([...l, yeni.trim().toLowerCase()])]);
            setYeni("");
          }}
        >
          Ekle
        </Button>
        <Button disabled={busy || !degisti} onClick={() => void op("yetkililer", { liste }, "Yetkililer kaydedildi.")}>
          Kaydet
        </Button>
      </div>
    </Box>
  );
}

function Telegram({ data, busy, op }: { data: AyarAnlik; busy: boolean; op: Op }) {
  const [chatId, setChatId] = useState(data.telegram.chatId);
  const secili = data.sohbetler.find((s) => s.chatId === data.telegram.chatId);
  return (
    <Box className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">Acil posta bildirimi (Telegram)</h3>
          <p className="text-sm text-muted-foreground">Acil sayılan postalar yalnız seçilen tek Telegram hesabına, kısa özetle gönderilir. Diğer abonelere gitmez.</p>
        </div>
        {data.telegram.acik ? <Tag tone="green">Açık{secili ? ` · ${secili.name || secili.chatId}` : ""}</Tag> : <Tag>Kapalı</Tag>}
      </div>
      {!data.telegramHazir ? (
        <p className="text-sm text-muted-foreground">Telegram botu tanımlı değil (AI İş Asistanı → Ayarlar).</p>
      ) : data.sohbetler.length === 0 ? (
        <p className="text-sm text-muted-foreground">Botu kullanma izni verilmiş Telegram hesabı yok. Kişi bota yazsın, AI İş Asistanı → Ayarlar’dan erişimini açın.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Bildirimin gideceği hesap" className="min-w-56">
            <select className={selectClass} value={chatId} onChange={(e) => setChatId(e.target.value)}>
              <option value="">Seçin</option>
              {data.sohbetler.map((s) => (
                <option key={s.chatId} value={s.chatId}>
                  {s.name || s.chatId}
                </option>
              ))}
            </select>
          </Field>
          {chatId !== data.telegram.chatId && (
            <Button disabled={busy} onClick={() => void op("telegram", { chatId }, "Kaydedildi.")}>
              Kaydet
            </Button>
          )}
          <Button
            variant={data.telegram.acik ? "outline" : "default"}
            disabled={busy || (!data.telegram.acik && !data.telegram.chatId)}
            onClick={() => void op("telegram", { acik: !data.telegram.acik }, data.telegram.acik ? "Bildirim kapatıldı." : "Bildirim açıldı.")}
          >
            {data.telegram.acik ? "Bildirimi kapat" : "Bildirimi aç"}
          </Button>
          {data.telegram.chatId && (
            <Button variant="ghost" disabled={busy} onClick={() => void op("telegramDene", {}, "Deneme mesajı gönderildi.")}>
              Deneme mesajı gönder
            </Button>
          )}
        </div>
      )}
    </Box>
  );
}

function Microsoft({ data, busy, op }: { data: AyarAnlik; busy: boolean; op: Op }) {
  const [clientId, setClientId] = useState(data.microsoft.clientId);
  const [secret, setSecret] = useState("");
  const [portal, setPortal] = useState(data.microsoft.portal);
  const degisti = clientId !== data.microsoft.clientId || secret.trim() !== "" || portal !== data.microsoft.portal;
  return (
    <div id="microsoft">
      <Box className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold">Microsoft bağlantısı (Hotmail / Outlook.com)</h3>
            <p className="text-sm text-muted-foreground">Microsoft, bu hesaplarda şifreyle girişi kapattı. Bir kez uygulama kaydı yapılır, sonra hesaplar “Microsoft ile bağlan” ile eklenir.</p>
          </div>
          {data.microsoft.clientId && data.microsoft.secretVar ? <Tag tone="green">Hazır</Tag> : <Tag>Kurulmadı</Tag>}
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>portal.azure.com → “Uygulama kayıtları” → “Yeni kayıt”. Ad: Çark Portal Posta.</li>
          <li>Desteklenen hesap türü: “Yalnızca kişisel Microsoft hesapları”.</li>
          <li>
            Yeniden yönlendirme URI’si: “Web” ve aşağıdaki adres{" "}
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
              onClick={() => navigator.clipboard.writeText(data.microsoft.geriDonus).then(() => toast.success("Kopyalandı."))}
            >
              {data.microsoft.geriDonus} <Copy className="h-3 w-3" />
            </button>
          </li>
          <li>Kayıttan sonra “Uygulama (istemci) kimliği”ni aşağıya girin.</li>
          <li>“Sertifikalar ve gizli diziler” → “Yeni istemci gizli dizisi” → oluşan “Değer”i aşağıya girin (bir kez görünür).</li>
        </ol>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Uygulama (istemci) kimliği">
            <Input value={clientId} placeholder="00000000-0000-0000-0000-000000000000" onChange={(e) => setClientId(e.target.value.trim())} />
          </Field>
          <Field label="İstemci gizli dizisi (değer)" hint={data.microsoft.secretVar ? "Kayıtlı. Değiştirmek için yenisini girin." : undefined}>
            <Input type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} />
          </Field>
          <Field label="Portal adresi" hint="Microsoft'un geri döneceği adres bundan oluşur." className="sm:col-span-2">
            <Input value={portal} onChange={(e) => setPortal(e.target.value.trim())} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button
            disabled={busy || !degisti}
            onClick={async () => {
              const r = await op("microsoft", { clientId, secret, portal }, "Kaydedildi.");
              if (r) setSecret("");
            }}
          >
            Kaydet
          </Button>
        </div>
      </Box>
    </div>
  );
}

function YapayZeka({ data, busy, op }: { data: AyarAnlik; busy: boolean; op: Op }) {
  const [posta, setPosta] = useState(String(data.yz.sinir.posta));
  const [token, setToken] = useState(String(data.yz.sinir.token));
  const degisti = posta !== String(data.yz.sinir.posta) || token !== String(data.yz.sinir.token);
  const tr = (n: number) => n.toLocaleString("tr-TR");
  const yuzde = (a: number, b: number) => Math.min(100, Math.round((a / Math.max(1, b)) * 100));
  const ortalama = data.yz.son30.posta > 0 ? Math.round(data.yz.son30.token / data.yz.son30.posta) : null;
  return (
    <Box className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">Yapay zekâ kullanımı ve sınırı</h3>
          <p className="text-sm text-muted-foreground">
            Tasarruf için: yoksayılan gönderenler ve son 3 postası hep önemsiz çıkan gönderenler yapay zekâya gitmez; bülten/reklam gibi toplu postalarda yalnız giriş
            kısmı, diğerlerinde eski yazışmalar ve bağlantılar atılarak en çok 3.000 karakter gönderilir. Sınır dolunca o günün kalan postalarına yalnız kurallar
            uygulanır.
          </p>
        </div>
        {data.yz.gemini ? <Tag tone="green">Gemini tanımlı</Tag> : <Tag tone="red">Gemini anahtarı yok</Tag>}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kullanim baslik="Bugün değerlendirilen posta" deger={`${tr(data.yz.bugun.posta)} / ${tr(data.yz.sinir.posta)}`} yuzde={yuzde(data.yz.bugun.posta, data.yz.sinir.posta)} />
        <Kullanim baslik="Bugün harcanan token" deger={`${tr(data.yz.bugun.token)} / ${tr(data.yz.sinir.token)}`} yuzde={yuzde(data.yz.bugun.token, data.yz.sinir.token)} />
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Son 30 gün</p>
          <p className="text-lg font-semibold">{tr(data.yz.son30.token)} token</p>
          <p className="text-xs text-muted-foreground">
            {tr(data.yz.son30.posta)} posta{ortalama !== null && ` · posta başına ~${tr(ortalama)} token`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <Field label="Günlük en çok posta">
          <Input className="w-32" inputMode="numeric" value={posta} onChange={(e) => setPosta(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Field label="Günlük en çok token">
          <Input className="w-40" inputMode="numeric" value={token} onChange={(e) => setToken(e.target.value.replace(/\D/g, ""))} />
        </Field>
        {degisti && (
          <Button disabled={busy} onClick={() => void op("yzSinir", { posta: Number(posta), token: Number(token) }, "Sınırlar kaydedildi.")}>
            Kaydet
          </Button>
        )}
      </div>
      {data.sonTur && (
        <p className="text-xs text-muted-foreground">
          Son kontrol: {zaman(data.sonTur.at)} ({Math.round(data.sonTur.sure / 1000)} sn){data.sonTur.hata ? ` · ${data.sonTur.hata}` : ""}
        </p>
      )}
    </Box>
  );
}

function Kullanim({ baslik, deger, yuzde }: { baslik: string; deger: string; yuzde: number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{baslik}</p>
      <p className="text-lg font-semibold">{deger}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={yuzde >= 90 ? "h-full bg-red-500" : yuzde >= 70 ? "h-full bg-amber-500" : "h-full bg-primary"} style={{ width: `${yuzde}%` }} />
      </div>
    </div>
  );
}
