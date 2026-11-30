"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, AlertTriangle, Mail, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Box, Empty, Field, Modal, PageHeader, Tag, selectClass } from "@/components/belgeler/ui";
import { useAyarlar, zaman, type AyarAnlik } from "@/components/posta/veri";
import { cn } from "@/lib/utils";
import type { Hesap } from "@/lib/posta/depo";

type Op = ReturnType<typeof useAyarlar>["op"];

export default function HesaplarPage() {
  const { data, hata, busy, op } = useAyarlar();
  const [imapAcik, setImapAcik] = useState<Hesap | "yeni" | null>(null);
  const [msAcik, setMsAcik] = useState(false);

  // Microsoft izin sayfasından dönüş sonucu.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ms = q.get("ms");
    if (!ms) return;
    if (ms === "ok") toast.success(`${q.get("adres")} ${q.get("yeni") === "1" ? "bağlandı" : "izni yenilendi"}. Postalar birkaç dakika içinde gelmeye başlar.`);
    else toast.error(`Microsoft hesabı bağlanamadı: ${q.get("mesaj") ?? ""}`);
    window.history.replaceState(null, "", "/posta/hesaplar");
  }, []);

  if (!data) return <Empty>{hata ?? "Yükleniyor…"}</Empty>;
  const msHazir = Boolean(data.microsoft.clientId && data.microsoft.secretVar);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Posta Hesapları"
        description="Bağlanan hesaplar 5 dakikada bir yalnız okunur: postalar okundu yapılmaz, silinmez, taşınmaz, hiçbir yere posta gönderilmez. İlk bağlantıda son 3 günün postaları alınır."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setMsAcik(true)}>
              <Mail className="h-4 w-4" /> Hotmail / Outlook bağla
            </Button>
            <Button onClick={() => setImapAcik("yeni")}>
              <Plus className="h-4 w-4" /> Gmail / diğer hesap ekle
            </Button>
          </div>
        }
      />

      {data.hesaplar.length === 0 ? (
        <Box>
          <Empty>Henüz hesap yok.</Empty>
        </Box>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.hesaplar.map((h) => (
            <HesapKart key={h.id} h={h} data={data} busy={busy} op={op} onDuzenle={() => setImapAcik(h)} />
          ))}
        </div>
      )}

      {imapAcik && <ImapForm key={imapAcik === "yeni" ? "yeni" : imapAcik.id} hesap={imapAcik === "yeni" ? null : imapAcik} data={data} op={op} onClose={() => setImapAcik(null)} />}
      {msAcik && <MsForm hazir={msHazir} onClose={() => setMsAcik(false)} />}
    </div>
  );
}

function HesapKart({ h, data, busy, op, onDuzenle }: { h: Hesap; data: AyarAnlik; busy: boolean; op: Op; onDuzenle: () => void }) {
  const [ad, setAd] = useState(h.ad);
  return (
    <Box className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: h.renk }} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{h.ad}</p>
          <p className="truncate text-sm text-muted-foreground">
            {h.adres} · {h.tur === "microsoft" ? "Microsoft" : h.host}
          </p>
        </div>
        {!h.etkin ? <Tag>Kapalı</Tag> : h.son_hata ? <Tag tone="red">Hata</Tag> : h.son_basari ? <Tag tone="green">Çalışıyor</Tag> : <Tag tone="blue">Bekliyor</Tag>}
      </div>
      {h.son_hata && (
        <p className="flex gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {h.son_hata}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Son başarılı okuma: {zaman(h.son_basari)} · Son deneme: {zaman(h.son_kontrol)}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Görünen ad" className="min-w-40 flex-1">
          <Input value={ad} maxLength={60} onChange={(e) => setAd(e.target.value)} />
        </Field>
        <div className="flex gap-1 pb-0.5">
          {data.renkler.map((r) => (
            <button
              key={r}
              type="button"
              title="Renk"
              className={cn("h-5 w-5 rounded-full border-2", r === h.renk ? "border-foreground" : "border-transparent")}
              style={{ background: r }}
              onClick={() => void op("hesapGuncelle", { id: h.id, renk: r })}
            />
          ))}
        </div>
        {ad.trim() && ad !== h.ad && (
          <Button size="sm" disabled={busy} onClick={() => void op("hesapGuncelle", { id: h.id, ad }, "Kaydedildi.")}>
            Kaydet
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            const r = await op("hesapDene", { id: h.id });
            if (r) toast.success(`Bağlantı çalışıyor: gelen kutusunda ${Number(r.posta).toLocaleString("tr-TR")} posta var.`);
          }}
        >
          Bağlantıyı dene
        </Button>
        {h.tur === "imap" ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={onDuzenle}>
            Şifre / sunucu değiştir
          </Button>
        ) : (
          <a href={`/api/posta/microsoft/baslat?hesap=${h.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
            Microsoft iznini yenile
          </a>
        )}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void op("hesapGuncelle", { id: h.id, etkin: !h.etkin }, h.etkin ? "Hesap kapatıldı." : "Hesap açıldı.")}>
          {h.etkin ? "Kapat" : "Aç"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`${h.adres} portaldan kaldırılsın mı? Portaldaki postaları da silinir; posta kutusunun kendisine dokunulmaz.`))
              void op("hesapSil", { id: h.id }, "Hesap kaldırıldı.");
          }}
        >
          Kaldır
        </Button>
      </div>
    </Box>
  );
}

function ImapForm({ hesap, data, op, onClose }: { hesap: Hesap | null; data: AyarAnlik; op: Op; onClose: () => void }) {
  const ilkHazir = hesap ? (data.hazir.find((x) => x.host === hesap.host)?.kod ?? "diger") : "gmail";
  const [hazir, setHazir] = useState(ilkHazir);
  const sec = data.hazir.find((x) => x.kod === hazir)!;
  const [ad, setAd] = useState(hesap?.ad ?? "");
  const [adres, setAdres] = useState(hesap?.adres ?? "");
  const [host, setHost] = useState(hesap?.host ?? sec.host);
  const [port, setPort] = useState(String(hesap?.port ?? 993));
  const [kullanici, setKullanici] = useState(hesap && hesap.kullanici !== hesap.adres ? hesap.kullanici : "");
  const [sifre, setSifre] = useState("");
  const [saving, setSaving] = useState(false);

  async function kaydet() {
    setSaving(true);
    try {
      const r = await op("imapHesap", { id: hesap?.id, ad, adres, host, port: Number(port), kullanici, sifre });
      if (r) {
        toast.success(`Bağlandı: gelen kutusunda ${Number(r.posta).toLocaleString("tr-TR")} posta var. Son 3 günün postaları birkaç dakika içinde gelir.`);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={hesap ? `${hesap.adres} · değiştir` : "Posta hesabı ekle"} description="Kaydetmeden önce bağlantı denenir. Şifre sunucuda şifrelenmiş saklanır ve bir daha gösterilmez.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Posta sağlayıcısı" className="sm:col-span-2" hint={sec.not}>
          <select
            className={selectClass}
            value={hazir}
            onChange={(e) => {
              setHazir(e.target.value);
              const h = data.hazir.find((x) => x.kod === e.target.value)!;
              setHost(h.host);
              setPort(String(h.port));
            }}
          >
            {data.hazir.map((h) => (
              <option key={h.kod} value={h.kod}>
                {h.ad}
              </option>
            ))}
          </select>
        </Field>
        <Field label="E-posta adresi">
          <Input type="email" value={adres} placeholder="ornek@gmail.com" onChange={(e) => setAdres(e.target.value)} />
        </Field>
        <Field label="Görünen ad" hint="ör. Patron Gmail, Şirket info">
          <Input value={ad} maxLength={60} onChange={(e) => setAd(e.target.value)} />
        </Field>
        {hazir === "diger" && (
          <>
            <Field label="Gelen posta sunucusu (IMAP)">
              <Input value={host} placeholder="mail.alanadi.com" onChange={(e) => setHost(e.target.value.trim())} />
            </Field>
            <Field label="Port" hint="Genelde 993 (SSL)">
              <select className={selectClass} value={port} onChange={(e) => setPort(e.target.value)}>
                <option value="993">993 (SSL)</option>
                <option value="143">143 (STARTTLS)</option>
              </select>
            </Field>
            <Field label="Kullanıcı adı" hint="Boşsa e-posta adresi kullanılır" className="sm:col-span-2">
              <Input value={kullanici} onChange={(e) => setKullanici(e.target.value)} />
            </Field>
          </>
        )}
        <Field label={hazir === "gmail" || hazir === "yandex" ? "Uygulama şifresi" : "Şifre"} className="sm:col-span-2" hint={hesap ? "Değiştirmeyecekseniz boş bırakın." : undefined}>
          <Input type="password" autoComplete="new-password" value={sifre} onChange={(e) => setSifre(e.target.value)} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Vazgeç
        </Button>
        <Button onClick={kaydet} disabled={saving || !adres || (!hesap && !sifre) || !host}>
          {saving ? "Bağlanılıyor…" : "Bağlan ve kaydet"}
        </Button>
      </div>
    </Modal>
  );
}

function MsForm({ hazir, onClose }: { hazir: boolean; onClose: () => void }) {
  const [ad, setAd] = useState("");
  return (
    <Modal open onClose={onClose} title="Hotmail / Outlook.com bağla" description="Microsoft'un kendi sayfası açılır; hesap sahibi giriş yapıp posta okuma iznini onaylar. Şifre portala girilmez.">
      {hazir ? (
        <div className="space-y-4">
          <Field label="Görünen ad" hint="ör. Patron Hotmail">
            <Input value={ad} maxLength={60} onChange={(e) => setAd(e.target.value)} />
          </Field>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Microsoft sayfasında bağlanacak hesabı seçin (patronun hesabı açık değilse “Başka hesap kullan”).</li>
            <li>İzin ekranında “Kabul et” deyin. İzin istediğiniz zaman account.microsoft.com → Gizlilik → Uygulamalar’dan geri alınabilir.</li>
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <a href={`/api/posta/microsoft/baslat?ad=${encodeURIComponent(ad)}`} className={buttonVariants()}>
              Microsoft’a git
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="flex gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            Önce Microsoft’ta bir kez uygulama kaydı yapılmalı ve kimlik bilgileri Ayarlar’a girilmeli.
          </p>
          <div className="flex justify-end">
            <Link href="/posta/ayarlar#microsoft" className={buttonVariants()}>
              Ayarlar’a git
            </Link>
          </div>
        </div>
      )}
    </Modal>
  );
}
