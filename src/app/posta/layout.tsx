"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/belgeler/ui";

type Ben = { eposta: string | null; yetkili: boolean; sahipsiz: boolean };

// Önemli Postalar yalnız yetkili kişilere açık. Asıl kontrol sunucuda (her API ucunda);
// bu kapı yalnız yetkisiz kişiye boş sayfa yerine açıklama gösterir.
export default function PostaLayout({ children }: { children: ReactNode }) {
  const [ben, setBen] = useState<Ben | null>(null);
  const [hata, setHata] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/posta/ben", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setBen)
      .catch(() => setHata(true));
  }, []);

  async function sahiplen() {
    if (!window.confirm(`Önemli Postalar modülü ${ben?.eposta} adresine açılacak. Başka kişileri sonra Ayarlar'dan ekleyebilirsiniz. Devam edilsin mi?`)) return;
    setBusy(true);
    try {
      const r = await fetch("/api/posta/ben", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sahiplen" }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      setBen(b);
      toast.success("Modül size açıldı.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Açılamadı.");
    } finally {
      setBusy(false);
    }
  }

  if (hata) return <p className="py-10 text-center text-sm text-muted-foreground">Kimlik bilgisi okunamadı. Sayfayı yenileyin.</p>;
  if (!ben) return <p className="py-10 text-center text-sm text-muted-foreground">Yükleniyor…</p>;
  if (ben.yetkili) return <>{children}</>;

  return (
    <Box className="mx-auto mt-10 max-w-lg space-y-4 text-center">
      <Lock className="mx-auto h-10 w-10 text-muted-foreground" />
      <h2 className="text-xl font-semibold">Bu bölüm yalnız yetkili kişilere açık</h2>
      {!ben.eposta ? (
        <p className="text-sm text-muted-foreground">Kimliğiniz doğrulanamadı. Portala Cloudflare girişiyle (portal.ozciftcipetrol.com) açın.</p>
      ) : ben.sahipsiz ? (
        <>
          <p className="text-sm text-muted-foreground">
            Modülün henüz yetkilisi yok. Kendinize açarsanız posta hesaplarını siz bağlar, diğer yetkilileri siz eklersiniz.
            <br />
            Giriş yapan: <b>{ben.eposta}</b>
          </p>
          <Button disabled={busy} onClick={sahiplen}>
            Modülü bana aç
          </Button>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Giriş yapan: <b>{ben.eposta}</b>. Erişim için modülün yetkilisinden sizi Ayarlar’a eklemesini isteyin.
        </p>
      )}
    </Box>
  );
}
