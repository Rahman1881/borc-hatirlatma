"use client";

import { useState } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { BAKIM_ISLERI } from "@/lib/bakim-turleri";
import type { Bakim } from "@/lib/arac-bakim";
import { Field, Modal, type Snapshot } from "./ui";

const MAX_MB = 20;
type Op = (action: string, payload?: Record<string, unknown>, okMessage?: string) => Promise<(Snapshot & { id?: number }) | null>;

function bugun() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Bakım / değişim kaydı: tarih, km, yapılan işler (birden çok), tutar, yer, not, fatura dosyası.
// `takipli`: bu araçta aralığı tanımlı işler (önce bunlar gösterilir).
export function BakimForm({
  varlikId,
  plaka,
  bakim,
  takipli,
  op,
  reload,
  onClose,
}: {
  varlikId: number;
  plaka: string;
  bakim?: Bakim;
  takipli: string[];
  op: Op;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const [tarih, setTarih] = useState(bakim?.tarih ?? bugun());
  const [km, setKm] = useState(bakim?.km ? String(bakim.km) : "");
  const [isler, setIsler] = useState<string[]>(bakim?.isler ?? []);
  const [diger, setDiger] = useState(bakim?.diger ?? "");
  const [tutar, setTutar] = useState(bakim?.tutar !== null && bakim?.tutar !== undefined ? String(bakim.tutar).replace(".", ",") : "");
  const [yer, setYer] = useState(bakim?.yer ?? "");
  const [notlar, setNotlar] = useState(bakim?.notlar ?? "");
  const [yeniDosyalar, setYeniDosyalar] = useState<File[]>([]);
  const [tumIsler, setTumIsler] = useState(false);
  const [saving, setSaving] = useState(false);

  const gorunen = BAKIM_ISLERI.filter((i) => tumIsler || takipli.includes(i.kod) || isler.includes(i.kod));
  const gizli = BAKIM_ISLERI.length - gorunen.length;

  function sec(kod: string) {
    setIsler((prev) => (prev.includes(kod) ? prev.filter((k) => k !== kod) : [...prev, kod]));
  }

  function dosyaEkle(list: FileList | null) {
    if (!list) return;
    const ok: File[] = [];
    for (const f of Array.from(list)) {
      if (f.size > MAX_MB * 1024 * 1024) toast.error(`"${f.name}" ${MAX_MB} MB'tan büyük, eklenmedi.`);
      else ok.push(f);
    }
    setYeniDosyalar((prev) => [...prev, ...ok]);
  }

  async function kaydet() {
    if (!tarih) return toast.error("Tarih girin.");
    if (isler.length === 0 && !diger.trim()) return toast.error("Yapılan işi seçin ya da “Diğer”e yazın.");
    setSaving(true);
    try {
      const res = await op("bakim", {
        id: bakim?.id,
        varlik_id: varlikId,
        tarih,
        km: km.replace(/[.\s]/g, "") || null,
        isler,
        diger,
        tutar: tutar.trim() || null,
        yer,
        notlar,
      });
      if (!res) return;
      const id = bakim?.id ?? res.id;
      if (yeniDosyalar.length > 0 && id) {
        let hata = 0;
        for (const f of yeniDosyalar) {
          const form = new FormData();
          form.set("bakimId", String(id));
          form.append("dosya", f);
          const up = await fetch("/api/belgeler/bakim-dosya", { method: "POST", body: form });
          if (!up.ok) {
            hata++;
            const body = (await up.json().catch(() => ({}))) as { error?: string };
            toast.error(body.error || `"${f.name}" yüklenemedi.`);
          }
        }
        await reload();
        if (hata > 0) toast.warning("Bakım kaydedildi ama bazı dosyalar yüklenemedi.");
        else toast.success("Bakım ve dosyalar kaydedildi.");
      } else {
        toast.success("Bakım kaydedildi.");
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`${plaka} · ${bakim ? "Bakımı düzenle" : "Bakım / değişim ekle"}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tarih">
          <Input type="date" value={tarih} max={bugun()} onChange={(e) => setTarih(e.target.value)} />
        </Field>
        <Field label="Araç kilometresi" hint="Sonraki değişim bu km'den hesaplanır. Yalnız süreye bağlı işlerde (ör. akü) boş bırakılabilir.">
          <Input inputMode="numeric" value={km} placeholder="ör. 250000" onChange={(e) => setKm(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>

        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-medium leading-none">Yapılan işler</span>
          <div className="flex flex-wrap gap-1.5">
            {gorunen.map((i) => {
              const on = isler.includes(i.kod);
              return (
                <button
                  key={i.kod}
                  type="button"
                  aria-pressed={on}
                  onClick={() => sec(i.kod)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm transition-colors",
                    on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  {i.ad}
                </button>
              );
            })}
            {gizli > 0 && (
              <button type="button" onClick={() => setTumIsler(true)} className="rounded-full px-3 py-1 text-sm text-primary hover:underline">
                + {gizli} iş daha
              </button>
            )}
          </div>
          <Input value={diger} maxLength={300} placeholder="Diğer (listede olmayan iş, ör. silecek, ampul)" onChange={(e) => setDiger(e.target.value)} />
        </div>

        <Field label="Tutar (TL)" hint="İsteğe bağlı">
          <Input inputMode="decimal" value={tutar} placeholder="ör. 4.500,00" onChange={(e) => setTutar(e.target.value.replace(/[^\d.,]/g, ""))} />
        </Field>
        <Field label="Servis / yer" hint="İsteğe bağlı">
          <Input value={yer} maxLength={120} placeholder="ör. Yetkili servis, Lastikçi Ahmet" onChange={(e) => setYer(e.target.value)} />
        </Field>
        <Field label="Notlar" className="sm:col-span-2">
          <Textarea value={notlar} rows={2} maxLength={2000} placeholder="ör. lastik markası/ebadı, kullanılan yağ" onChange={(e) => setNotlar(e.target.value)} />
        </Field>

        <div className="space-y-2 sm:col-span-2">
          <span className="block text-sm font-medium leading-none">Fatura / fiş</span>
          {(bakim?.dosyalar ?? []).map((d) => (
            <div key={d.id} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <a href={`/api/belgeler/bakim-dosya/${d.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">
                {d.ad}
              </a>
              <button
                type="button"
                title="Dosyayı sil"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => {
                  if (window.confirm(`"${d.ad}" silinsin mi?`)) void op("bakimDosyaSil", { id: d.id }, "Dosya silindi.").then((r) => r && onClose());
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          {yeniDosyalar.map((f, i) => (
            <div key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-1.5 text-sm">
              <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">yüklenecek</span>
              <button type="button" title="Çıkar" className="text-muted-foreground hover:text-destructive" onClick={() => setYeniDosyalar((p) => p.filter((_, j) => j !== i))}>
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          <Input
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx"
            onChange={(e) => {
              dosyaEkle(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Vazgeç
        </Button>
        <Button onClick={kaydet} disabled={saving}>
          {saving ? "Kaydediliyor…" : "Kaydet"}
        </Button>
      </div>
    </Modal>
  );
}
