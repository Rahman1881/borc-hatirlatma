// Next.js sunucu açılırken bir kez çağırır.
export async function register() {
  // Arka plan işleri yalnız Node çalışma ortamında ve canlıda başlasın; geliştirme
  // ortamında her açılışta Chrome başlatmayalım, Google'a tarama isteği atmayalım.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  // WhatsApp resmi API: ham webhook kayıtlarında kalmış mesajları tabloya alır (tekrar zararsız).
  try {
    const { reprocessWebhookLog } = await import("@/lib/wa-cloud");
    const r = reprocessWebhookLog();
    if (r.stored > 0) console.log(`[whatsapp-cloud] ham kayıtlardan ${r.stored} mesaj alındı (${r.rows} kayıt tarandı)`);
  } catch (err) {
    console.error("[whatsapp-cloud] ham kayıt işleme hatası:", err);
  }
  const { autoStartWhatsApp } = await import("@/lib/whatsapp");
  autoStartWhatsApp();
  // Müşteri Bulucu → Yeni İşletmeler: haftalık otomatik tarama.
  const { startProspectScheduler } = await import("@/lib/prospect-watch");
  startProspectScheduler();
  // Zam/İndirim Tahmini: sabah pompa fiyatı kontrolü + eksik veri hatırlatması.
  const { startForecastScheduler } = await import("@/lib/fuel-forecast");
  startForecastScheduler();
  // Resmî Gazete: saatte bir bakıp kritik (ÖTV, EPDK, akaryakıt…) yeni düzenlemeyi bildirir.
  const { startGazetteScheduler } = await import("@/lib/resmi-gazete");
  startGazetteScheduler();
  // Şirket ve Özlük Belgeleri: süresi yaklaşan belgeler için günlük Telegram hatırlatması.
  const { startBelgeScheduler } = await import("@/lib/belgeler");
  startBelgeScheduler();
  // Yakıt Ofisi → RotaNet: seçilen filoların yakıt alımlarını 15 dakikada bir gönderir.
  const { startRotaNetScheduler } = await import("@/lib/rotanet");
  startRotaNetScheduler();
  // Önemli Postalar: bağlı posta hesaplarını 5 dakikada bir okur (yalnız okuma).
  const { startPostaScheduler } = await import("@/lib/posta/toplayici");
  startPostaScheduler();
}
