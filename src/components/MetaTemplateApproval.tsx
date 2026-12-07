"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

// Şablonlar sayfası: her şablonun WhatsApp resmi API (Meta) onay durumu ve onaya gönderme.

export type MetaTemplate = {
  id: number;
  metaName: string | null;
  status: string | null;
  category: string | null;
  reason: string | null;
  header: boolean;
  updatedAt: string | null;
  changed: boolean;
  suggested: "UTILITY" | "MARKETING";
};

export type MetaSnapshot = { connected: boolean; hasLogo: boolean; templates: MetaTemplate[] };

const DURUM: Record<string, { ad: string; renk: string }> = {
  PENDING: { ad: "İncelemede", renk: "bg-amber-100 text-amber-800" },
  APPROVED: { ad: "Onaylandı", renk: "bg-green-100 text-green-800" },
  REJECTED: { ad: "Reddedildi", renk: "bg-red-100 text-red-800" },
  PAUSED: { ad: "Duraklatıldı", renk: "bg-orange-100 text-orange-800" },
  DISABLED: { ad: "Devre dışı", renk: "bg-red-100 text-red-800" },
  IN_APPEAL: { ad: "İtirazda", renk: "bg-amber-100 text-amber-800" },
};

const NEDEN: Record<string, string> = {
  INVALID_FORMAT: "Biçim hatalı",
  TAG_CONTENT_MISMATCH: "Kategori içerikle uyuşmuyor (ör. kampanya metni Hizmet seçilmiş)",
  PROMOTIONAL: "Tanıtım içeriği Hizmet kategorisinde",
  ABUSIVE_CONTENT: "Uygunsuz içerik",
  SCAM: "Dolandırıcılık şüphesi",
};

const KATEGORI = {
  UTILITY: "Hizmet (borç, hesap bildirimi)",
  MARKETING: "Pazarlama (kampanya, indirim, zam)",
} as const;

export function useMetaTemplates() {
  const [data, setData] = useState<MetaSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const istek = useCallback(async (body?: Record<string, unknown>, basari?: string) => {
    setBusy(true);
    try {
      const r = await fetch("/api/whatsapp-cloud/templates", body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : undefined);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "İşlem başarısız.");
      setData(d);
      if (basari) toast.success(basari);
      return d as MetaSnapshot;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "İşlem başarısız.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // İncelemede bekleyen varsa açılışta Meta'dan güncel durumu da çek.
    void istek().then((d) => {
      if (d?.connected && d.templates.some((t) => t.status === "PENDING" || t.status === "IN_APPEAL")) void istek({ action: "yenile" });
    });
  }, [istek]);

  return { data, busy, istek };
}

export function MetaTemplateApproval({
  t,
  hasLogo,
  busy,
  istek,
}: {
  t: MetaTemplate;
  hasLogo: boolean;
  busy: boolean;
  istek: ReturnType<typeof useMetaTemplates>["istek"];
}) {
  const [kategori, setKategori] = useState<"UTILITY" | "MARKETING">(
    (t.category === "UTILITY" || t.category === "MARKETING" ? t.category : t.suggested)
  );
  const [logolu, setLogolu] = useState(t.status ? t.header : hasLogo);
  const durum = t.status ? DURUM[t.status] ?? { ad: t.status, renk: "bg-muted" } : null;
  const gonderildi = Boolean(t.status);
  // Meta incelemedeki şablonun düzenlenmesine izin vermiyor; onaylı şablonun kategorisi de değişmez.
  const incelemede = t.status === "PENDING" || t.status === "IN_APPEAL";
  const tekrarGerek = t.changed || t.status === "REJECTED" || t.status === "PAUSED";

  return (
    <div className="mt-3 space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Meta onayı (resmi API)</span>
        {durum ? (
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${durum.renk}`}>{durum.ad}</span>
        ) : (
          <span className="rounded bg-muted px-2 py-0.5 text-xs">Gönderilmedi</span>
        )}
      </div>

      {gonderildi && (
        <p className="text-xs text-muted-foreground">
          Meta adı: <code>{t.metaName}</code> · {t.category ? KATEGORI[t.category as keyof typeof KATEGORI] ?? t.category : "—"}
          {t.header ? " · logolu" : ""}
        </p>
      )}
      {t.reason && (
        <p className="text-xs text-destructive">Red gerekçesi: {NEDEN[t.reason] ?? t.reason}</p>
      )}
      {t.changed && (
        <p className="text-xs text-amber-700">
          Metni Meta&apos;ya gönderdikten sonra değiştirdiniz. Resmi API&apos;de Meta&apos;daki eski metin kullanılır; yeniden onaya gönderin.
        </p>
      )}

      {(!gonderildi || tekrarGerek) && !incelemede && (
        <div className="flex flex-wrap items-center gap-3">
          <select
            className="h-8 rounded-md border bg-background px-2 text-xs"
            value={kategori}
            disabled={gonderildi}
            onChange={(e) => setKategori(e.target.value as "UTILITY" | "MARKETING")}
            title={gonderildi ? "Meta, gönderilmiş şablonun kategorisini değiştirmeye izin vermiyor." : undefined}
          >
            <option value="UTILITY">{KATEGORI.UTILITY}</option>
            <option value="MARKETING">{KATEGORI.MARKETING}</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={logolu} disabled={!hasLogo} onChange={(e) => setLogolu(e.target.checked)} />
            Logolu {!hasLogo && "(logo yüklenmemiş)"}
          </label>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void istek({ action: "gonder", id: t.id, kategori, logolu: logolu && hasLogo }, "Şablon Meta'ya onaya gönderildi.")
            }
          >
            {gonderildi ? "Yeniden onaya gönder" : "Meta'ya onaya gönder"}
          </Button>
        </div>
      )}
      {!gonderildi && (
        <p className="text-xs text-muted-foreground">
          Önerilen kategori: {KATEGORI[t.suggested]}. Yanlış kategori seçilirse Meta şablonu reddeder ya da kendisi değiştirir.
        </p>
      )}
    </div>
  );
}
