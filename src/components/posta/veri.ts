"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Hesap, Liste, Mesaj } from "@/lib/posta/depo";
import type { Kural } from "@/lib/posta/siniflandir";
import type { SonTur, TelegramAyar } from "@/lib/posta/ayar";

export type PostaAnlik = {
  liste: Liste;
  mesajlar: Mesaj[];
  sayilar: { yeni: number; acil: number; yapilacak: number; bekleyen: number };
  hesaplar: { id: number; ad: string; adres: string; renk: string; etkin: boolean; son_hata: string | null; son_basari: number | null }[];
  sonTur: SonTur | null;
  gemini: boolean;
  yzSinir: string | null;
};

export type AyarAnlik = {
  ben: string;
  hesaplar: Hesap[];
  kurallar: Kural[];
  talimat: string;
  telegram: TelegramAyar;
  telegramHazir: boolean;
  sohbetler: { chatId: string; name: string }[];
  microsoft: { clientId: string; secretVar: boolean; portal: string; geriDonus: string };
  yetkililer: string[];
  hazir: { kod: string; ad: string; host: string; port: number; not?: string }[];
  renkler: string[];
  yz: {
    gemini: boolean;
    bugun: { posta: number; token: number };
    son30: { posta: number; token: number };
    sinir: { posta: number; token: number };
  };
  talimatSiniri: number;
  sonTur: SonTur | null;
};

async function istek<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "İşlem yapılamadı.");
  return data;
}

// Bir uç noktanın verisi + işlem çağrısı (her işlem güncel veriyi döndürür).
function useUc<T>(url: string, yenileMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const reload = useCallback(async () => {
    try {
      setData(await istek<T>(url));
      setHata(null);
    } catch (e) {
      setHata(e instanceof Error ? e.message : "Okunamadı.");
    }
  }, [url]);

  useEffect(() => {
    let iptal = false;
    const yukle = () =>
      istek<T>(url)
        .then((d) => !iptal && !busyRef.current && (setData(d), setHata(null)))
        .catch((e) => !iptal && setHata(e instanceof Error ? e.message : "Okunamadı."));
    void yukle();
    const t = yenileMs ? setInterval(yukle, yenileMs) : null;
    return () => {
      iptal = true;
      if (t) clearInterval(t);
    };
  }, [url, yenileMs]);

  const op = useCallback(
    async (action: string, payload: Record<string, unknown> = {}, okMessage?: string): Promise<(T & Record<string, unknown>) | null> => {
      setBusy(true);
      busyRef.current = true;
      try {
        const r = await istek<T & Record<string, unknown>>(url.split("?")[0], { action, ...payload });
        setData(r);
        if (okMessage) toast.success(okMessage);
        return r;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "İşlem yapılamadı.");
        return null;
      } finally {
        setBusy(false);
        busyRef.current = false;
      }
    },
    [url]
  );

  return { data, hata, busy, reload, op };
}

export function usePosta(liste: Liste) {
  const u = useUc<PostaAnlik>(`/api/posta?liste=${liste}`, 60_000);
  const { op: hamOp } = u;
  // İşlem yanıtı aynı listeyi döndürsün.
  const op = useCallback((action: string, payload: Record<string, unknown> = {}, okMessage?: string) => hamOp(action, { liste, ...payload }, okMessage), [hamOp, liste]);
  return { ...u, op };
}

export function useAyarlar() {
  return useUc<AyarAnlik>("/api/posta/ayarlar");
}

export function zaman(ms: number | null | undefined): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const bugun = new Date();
  const ayniGun = d.toDateString() === bugun.toDateString();
  return ayniGun
    ? d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: d.getFullYear() === bugun.getFullYear() ? undefined : "numeric", hour: "2-digit", minute: "2-digit" });
}

export function boyutYaz(b: number) {
  return b >= 1048576 ? `${(b / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
}
