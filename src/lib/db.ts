import Database from "better-sqlite3";
import path from "path";

const dbPath = path.join(process.cwd(), "data.db");

let db: Database.Database;

function getDb(): Database.Database {
  if (!db) {
    db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    initDb(db);
  }
  return db;
}

function initDb(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT,
      filo_code TEXT,
      name TEXT NOT NULL,
      phone TEXT,
      total_debt REAL NOT NULL DEFAULT 0,
      overdue_debt REAL NOT NULL DEFAULT 0,
      credit_limit REAL DEFAULT 0,
      city TEXT,
      district TEXT,
      email TEXT,
      fuel_access TEXT,
      filo_group TEXT,
      ozel_kod TEXT,
      toplam_alacak REAL DEFAULT 0,
      tarihli_bakiye REAL DEFAULT 0,
      son_durum REAL DEFAULT 0,
      toplam_risk REAL DEFAULT 0,
      source TEXT DEFAULT 'yakit',
      raw_data TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      template_id INTEGER,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      twilio_sid TEXT,
      error TEXT,
      sent_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (template_id) REFERENCES templates(id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- Günlük akaryakıt fiyatları (marka x il x yakıt). Her gün otomatik tazelenir.
    CREATE TABLE IF NOT EXISTS fuel_prices (
      tarih TEXT NOT NULL,        -- YYYY-MM-DD
      il TEXT NOT NULL,           -- ör. Sakarya
      plaka INTEGER NOT NULL,     -- ör. 54
      marka TEXT NOT NULL,        -- ör. Petrol Ofisi
      yakit TEXT NOT NULL,        -- benzin | motorin | lpg
      fiyat REAL NOT NULL,
      kaynak TEXT NOT NULL DEFAULT 'manuel', -- epdk | manuel
      updated_at TEXT DEFAULT (datetime('now','localtime')),
      PRIMARY KEY (tarih, plaka, marka, yakit)
    );

    -- Telegram bot aboneleri: bota yazan herkesin chat'i burada tutulur.
    -- allowed (ensureTelegramAccessColumn ile eklenir) = botu kullanabilir;
    -- enabled = otomatik raporları alır (yalnız allowed=1 ise).
    CREATE TABLE IF NOT EXISTS telegram_chats (
      chat_id TEXT PRIMARY KEY,
      name TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      first_seen TEXT DEFAULT (datetime('now','localtime')),
      last_seen TEXT DEFAULT (datetime('now','localtime'))
    );

    -- AI Asistan sohbet geçmişi (eski "Eski Sohbetler" bölümü).
    -- Önceden tarayıcı localStorage'ında tutuluyordu; 7/24 açık sunucuya
    -- geçtiğimiz için artık veritabanında saklanır (cihazdan bağımsız, kalıcı).
    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT 'Yeni Sohbet',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,                 -- 'user' | 'ai'
      text TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
    );

    -- Müşteri Bulucu: kaydedilen müşteriler ve geçmiş taramalar.
    -- Önceden tarayıcı localStorage'ında tutuluyordu; 7/24 açık sunucuya geçince
    -- veritabanına alındı. Tam nesne JSON olarak data sütununda saklanır;
    -- diğer sütunlar sıralama/güncelleme içindir.
    CREATE TABLE IF NOT EXISTS musteri_saved (
      id TEXT PRIMARY KEY,              -- işletme (lead) id'si
      saved_at INTEGER NOT NULL,        -- ms cinsinden zaman damgası
      data TEXT NOT NULL                -- SavedCustomer JSON
    );

    CREATE TABLE IF NOT EXISTS musteri_history (
      id TEXT PRIMARY KEY,
      scanned_at INTEGER NOT NULL,      -- ms cinsinden zaman damgası
      data TEXT NOT NULL                -- ScanHistoryEntry JSON
    );

    -- Müşteri Bulucu: potansiyel müşterilere WhatsApp'tan atılan ilk tanıtım
    -- mesajının şablonları. Borç hatırlatma şablonlarından (templates) ayrı
    -- tutulur ki Mesaj Gönder ekranına karışmasın.
    CREATE TABLE IF NOT EXISTS prospect_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- Zam/İndirim Tahmini (src/lib/fuel-forecast.ts). market_prices: her iş günü ICE
    -- kapanışları (ice = Akdeniz motorini, med = Akdeniz benzini; sütunlar sonradan eklenir) ve
    -- TCMB kuru; ho/rb eski Yahoo verisidir. Kontrat değişince seri zincirlenir. pump_prices: Petrol Ofisi Serdivan arşivinden
    -- günlük pompa fiyatları (gerçekleşen zam/indirimler buradan çıkarılır).
    CREATE TABLE IF NOT EXISTS market_prices (
      tarih TEXT PRIMARY KEY,     -- YYYY-MM-DD (Londra işlem günü)
      ho REAL,
      ho_kontrat TEXT,            -- ör. HOX26.NYM
      rb REAL,
      rb_kontrat TEXT,
      brent REAL,                 -- bilgi amaçlı ($/varil)
      usd REAL NOT NULL,
      fetched_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pump_prices (
      tarih TEXT NOT NULL,
      yakit TEXT NOT NULL,        -- motorin | benzin
      fiyat REAL NOT NULL,
      PRIMARY KEY (tarih, yakit)
    );
    -- Dağıtıcının günlük "BENZİN/MOTORİN DEĞERİ" mesajı; akşam tahmini bunun üzerine kurulur.
    CREATE TABLE IF NOT EXISTS official_values (
      tarih TEXT NOT NULL,        -- mesajın günü; değer bir önceki kapanışa kadarki veriyledir
      yakit TEXT NOT NULL,        -- motorin | benzin
      deger REAL NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (tarih, yakit)
    );

    -- Müşteri Bulucu → "Yeni İşletmeler" takibi. Seçilen ildeki seçili türlerin Google
    -- Haritalar kimlikleri haftalık (ücretsiz "IDs Only") taramayla toplanır; önceki
    -- taramada olmayan kimlik "yeni" sayılır. Google kuralları gereği kimlikler süresiz
    -- saklanabilir, işletme ayrıntıları (prospect_new.details) en fazla 30 gün tutulur.
    CREATE TABLE IF NOT EXISTS prospect_seen (
      place_id TEXT NOT NULL,
      il TEXT NOT NULL,
      first_seen INTEGER NOT NULL,      -- ms
      last_seen INTEGER NOT NULL,       -- ms
      PRIMARY KEY (place_id, il)
    );
    -- Hangi (il, tür) için temel liste çıkarıldı. Temel listesi olmayan türün bulduğu
    -- kimlikler "yeni" sayılmaz (yoksa yeni eklenen bir türün tamamı yeni görünürdü).
    CREATE TABLE IF NOT EXISTS prospect_baselines (
      il TEXT NOT NULL,
      profile TEXT NOT NULL,
      done_at INTEGER NOT NULL,
      PRIMARY KEY (il, profile)
    );
    CREATE TABLE IF NOT EXISTS prospect_scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      il TEXT NOT NULL,
      started_by TEXT,                  -- manual | schedule
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      status TEXT NOT NULL,             -- running | done | error
      progress REAL NOT NULL DEFAULT 0, -- 0..1
      requests INTEGER NOT NULL DEFAULT 0,
      found INTEGER NOT NULL DEFAULT 0,
      new_count INTEGER NOT NULL DEFAULT 0,
      future_count INTEGER NOT NULL DEFAULT 0,
      baseline INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS prospect_new (
      place_id TEXT NOT NULL,
      il TEXT NOT NULL,
      scan_id INTEGER NOT NULL,
      first_seen INTEGER NOT NULL,      -- ms
      profile TEXT,
      business_status TEXT,
      opening_date TEXT,                -- YYYY-MM-DD (yakında açılacaklar)
      details TEXT,                     -- Lead JSON
      details_at INTEGER,               -- ms
      PRIMARY KEY (place_id, il)
    );

    -- WhatsApp resmi API (Cloud API, coexistence): Meta'nın webhook ile gönderdiği
    -- gelen/giden mesajlar, telefondan yazılanlar (echo) ve geçmiş sohbetler. wamid,
    -- Meta'nın mesaj kimliği; geçmiş aktarımı tekrar edebildiği için tekil.
    CREATE TABLE IF NOT EXISTS wa_cloud_messages (
      wamid TEXT PRIMARY KEY,
      direction TEXT NOT NULL,          -- in (müşteriden) | out (bizden)
      contact TEXT NOT NULL,            -- müşterinin numarası (90XXXXXXXXXX)
      ts INTEGER NOT NULL,              -- unix saniye
      type TEXT,
      body TEXT,
      status TEXT,                      -- sent | delivered | read | failed (giden mesajlar)
      source TEXT,                      -- webhook | echo | history | api
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );
    CREATE INDEX IF NOT EXISTS idx_wa_cloud_messages_contact ON wa_cloud_messages(contact, ts);

    -- Telefondaki WhatsApp Business rehberinden gelen kişiler (smb_app_state_sync) ve
    -- mesaj atanların profil adları.
    CREATE TABLE IF NOT EXISTS wa_cloud_contacts (
      phone TEXT PRIMARY KEY,
      name TEXT,
      updated_at TEXT
    );

    -- Meta'dan gelen ham webhook'lar (son 500). Yeni/tanınmayan alanları incelemek için.
    CREATE TABLE IF NOT EXISTS wa_cloud_webhook_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      received_at TEXT DEFAULT (datetime('now','localtime')),
      field TEXT,
      payload TEXT
    );

    -- Telegram "yakınımdaki müşteriler": bir konum paylaşıldığında bulunan tüm
    -- sonuçlar burada saklanır. "devam" denince aynıları tekrar gönderilmesin diye
    -- kaç tanesinin gönderildiği (sent) tutulur. Her chat için tek kayıt.
    CREATE TABLE IF NOT EXISTS telegram_nearby_cache (
      chat_id TEXT PRIMARY KEY,
      leads TEXT NOT NULL,
      sent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- Telegram vardiya raporu: VRD klasörüne yeni vardiya dosyası düşünce o vardiya
    -- raporlanıp abonelere gönderilir. Aynı dosya iki kez gönderilmesin diye
    -- gönderilen her dosya burada işaretlenir. İlk açılışta mevcut dosyalar toplu
    -- olarak işaretlenir (geçmiş için spam atılmaz).
    CREATE TABLE IF NOT EXISTS telegram_reported_shifts (
      file TEXT PRIMARY KEY,
      reported_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- Günlük haber bülteni önbelleği: aynı gün için haberler bir kez üretilir
    -- (Google Haberler RSS + Gemini açıklaması), tekrar istenirse önbellekten döner.
    -- Resmî Gazete takibi (src/lib/resmi-gazete.ts): görülen düzenlemeler. bulten = günlük
    -- bültende yer aldı; alerted = kritik başlık için anında uyarı gönderildi.
    CREATE TABLE IF NOT EXISTS rg_items (
      url TEXT PRIMARY KEY,
      tarih TEXT NOT NULL,            -- YYYY-MM-DD
      sayi TEXT,
      mukerrer INTEGER NOT NULL DEFAULT 0,
      bolum TEXT,
      baslik TEXT NOT NULL,
      kritik INTEGER NOT NULL DEFAULT 0,
      seen_at INTEGER NOT NULL,
      bulten INTEGER NOT NULL DEFAULT 0,
      alerted INTEGER NOT NULL DEFAULT 0
    );

    -- Şirket ve Özlük Belgeleri (src/lib/belgeler.ts). belge_varliklar: belgelerin bağlandığı
    -- araçlar (plaka) ve personel. belgeler: kapsam = sirket | arac | personel; bitis boşsa
    -- süresiz; yenilenen belgenin eskisi durum = 'arsiv' olur. Dosyalar data/belgeler/<id>/
    -- klasöründedir; belge_hatirlatma gönderilen hatırlatmaları (eşik başına bir kez) tutar.
    CREATE TABLE IF NOT EXISTS belge_varliklar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tur TEXT NOT NULL,              -- arac | personel
      ad TEXT NOT NULL,
      aciklama TEXT NOT NULL DEFAULT '',
      aktif INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS belgeler (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kapsam TEXT NOT NULL,
      varlik_id INTEGER,
      tur TEXT NOT NULL,
      belge_no TEXT NOT NULL DEFAULT '',
      kurum TEXT NOT NULL DEFAULT '',
      baslangic TEXT,                 -- YYYY-MM-DD
      bitis TEXT,                     -- YYYY-MM-DD; boş = süresiz
      hatirlat TEXT NOT NULL DEFAULT '30,15,7,1',
      notlar TEXT NOT NULL DEFAULT '',
      durum TEXT NOT NULL DEFAULT 'gecerli',
      onceki_id INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS belge_dosyalar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      belge_id INTEGER NOT NULL,
      ad TEXT NOT NULL,               -- kullanıcının yüklediği dosya adı
      yol TEXT NOT NULL,              -- diskteki (rastgele) ad
      tip TEXT NOT NULL,
      boyut INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS belge_hatirlatma (
      belge_id INTEGER NOT NULL,
      anahtar TEXT NOT NULL,
      sent_at INTEGER NOT NULL,
      PRIMARY KEY (belge_id, anahtar)
    );

    -- Şirket Araçları: bakım/değişim kayıtları ve km okumaları (src/lib/arac-bakim.ts).
    -- Araçlar belge_varliklar'daki tur = 'arac' kayıtlarıdır. isler: JSON bakım işi kodları
    -- (src/lib/bakim-turleri.ts). Bakım dosyaları data/arac-bakim/<bakim>/ klasöründedir.
    CREATE TABLE IF NOT EXISTS arac_km (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      varlik_id INTEGER NOT NULL,
      tarih TEXT NOT NULL,            -- YYYY-MM-DD
      km INTEGER NOT NULL,
      notlar TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS arac_bakim (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      varlik_id INTEGER NOT NULL,
      tarih TEXT NOT NULL,            -- YYYY-MM-DD
      km INTEGER,                     -- boş olabilir (ör. yalnız akü)
      isler TEXT NOT NULL DEFAULT '[]',
      diger TEXT NOT NULL DEFAULT '',
      tutar REAL,
      yer TEXT NOT NULL DEFAULT '',
      notlar TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS arac_bakim_dosyalar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bakim_id INTEGER NOT NULL,
      ad TEXT NOT NULL,
      yol TEXT NOT NULL,
      tip TEXT NOT NULL,
      boyut INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    -- Gönderilen bakım hatırlatmaları (araç|iş|son bakım|eşik).
    CREATE TABLE IF NOT EXISTS arac_bakim_hatirlatma (
      anahtar TEXT PRIMARY KEY,
      sent_at INTEGER NOT NULL
    );

    -- Önemli Postalar: patronun posta hesapları (yalnız okunur). Şifre / Microsoft
    -- yenileme anahtarı şifrelenmiş durur (anahtar dosyası data/posta/ altında).
    CREATE TABLE IF NOT EXISTS posta_hesaplar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ad TEXT NOT NULL DEFAULT '',            -- görünen ad, ör. "Patron Gmail"
      adres TEXT NOT NULL,                    -- e-posta adresi
      tur TEXT NOT NULL,                      -- imap | microsoft
      host TEXT NOT NULL DEFAULT '',
      port INTEGER NOT NULL DEFAULT 993,
      kullanici TEXT NOT NULL DEFAULT '',
      gizli TEXT NOT NULL DEFAULT '',         -- şifrelenmiş şifre ya da yenileme anahtarı
      renk TEXT NOT NULL DEFAULT '',
      etkin INTEGER NOT NULL DEFAULT 1,
      uidvalidity TEXT,                       -- gelen kutusu kimliği (değişirse baştan)
      son_uid INTEGER,                        -- işlenen son posta
      son_kontrol INTEGER,
      son_basari INTEGER,
      son_hata TEXT,
      created_at INTEGER NOT NULL
    );

    -- Okunan postalar. onem: 0 önemsiz, 1 düşük, 2 önemli, 3 acil. Önemsizler kısa süre tutulur.
    CREATE TABLE IF NOT EXISTS posta_mesajlar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hesap_id INTEGER NOT NULL,
      uidvalidity TEXT NOT NULL,
      uid INTEGER NOT NULL,
      message_id TEXT,
      tarih INTEGER NOT NULL,                 -- postanın geliş zamanı (ms)
      gonderen_ad TEXT NOT NULL DEFAULT '',
      gonderen_adres TEXT NOT NULL DEFAULT '',
      alici TEXT NOT NULL DEFAULT '',
      konu TEXT NOT NULL DEFAULT '',
      metin TEXT NOT NULL DEFAULT '',         -- düz metin (en çok ~30 bin karakter)
      ekler TEXT NOT NULL DEFAULT '[]',       -- JSON: [{ ad, tip, boyut }] — ekler diske yazılmaz, açılınca kutudan okunur
      onem INTEGER NOT NULL DEFAULT 0,
      kaynak TEXT NOT NULL DEFAULT '',        -- kural | yz | kural+yz | yok
      neden TEXT NOT NULL DEFAULT '',
      ozet TEXT NOT NULL DEFAULT '',
      yapilacak TEXT NOT NULL DEFAULT '',
      yz_durum TEXT NOT NULL DEFAULT 'bekliyor', -- bekliyor | tamam | yok (YZ kapalı/limit) | hata
      yz_deneme INTEGER NOT NULL DEFAULT 0,
      durum TEXT NOT NULL DEFAULT 'yeni',     -- yeni | goruldu | yapilacak | tamam | onemsiz
      bildirildi INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE (hesap_id, uidvalidity, uid)
    );
    CREATE INDEX IF NOT EXISTS posta_mesajlar_tarih ON posta_mesajlar (tarih);
    CREATE INDEX IF NOT EXISTS posta_mesajlar_msgid ON posta_mesajlar (message_id);

    -- Patronun kuralları. tur: gonderen | kelime; etki: acil | onemli | yoksay
    CREATE TABLE IF NOT EXISTS posta_kurallar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tur TEXT NOT NULL,
      deger TEXT NOT NULL,
      etki TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    -- Yakıt Ofisi → RotaNet: bir bağlantı = bir RotaNet anahtarı + seçilen filolar.
    -- Anahtarın kendisi burada değil, settings tablosunda durur (rotanet_key_<id>).
    CREATE TABLE IF NOT EXISTS rotanet_baglantilar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sirket TEXT NOT NULL DEFAULT '',        -- RotaNet'in anahtar için döndürdüğü şirket adı
      filolar TEXT NOT NULL DEFAULT '[]',     -- JSON: [{ id, ad, kod }]
      etkin INTEGER NOT NULL DEFAULT 1,
      anahtar_gecersiz INTEGER NOT NULL DEFAULT 0,
      son_gonderim INTEGER,                   -- son başarılı gönderim (ms)
      son_deneme INTEGER,
      son_sonuc TEXT,                         -- JSON
      son_hata TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telegram_news_cache (
      gun TEXT PRIMARY KEY,           -- YYYY-MM-DD
      text TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      total_rows INTEGER NOT NULL,
      imported_rows INTEGER NOT NULL,
      uploaded_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS invoice_buyer_overrides (
      source_tax_number TEXT PRIMARY KEY,
      tax_number TEXT NOT NULL,
      buyer_type TEXT NOT NULL,
      buyer_name TEXT NOT NULL,
      buyer_surname TEXT DEFAULT '',
      tax_office TEXT DEFAULT '',
      city TEXT DEFAULT '',
      district TEXT DEFAULT '',
      address TEXT DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime'))
    );
  `);

  // Add Siber Excel columns if they don't exist (migration)
  const columns = db.prepare("PRAGMA table_info(customers)").all() as { name: string }[];
  const columnNames = columns.map((c) => c.name);
  if (!columnNames.includes("ozel_kod")) {
    db.exec("ALTER TABLE customers ADD COLUMN ozel_kod TEXT");
  }
  if (!columnNames.includes("toplam_alacak")) {
    db.exec("ALTER TABLE customers ADD COLUMN toplam_alacak REAL DEFAULT 0");
  }
  if (!columnNames.includes("tarihli_bakiye")) {
    db.exec("ALTER TABLE customers ADD COLUMN tarihli_bakiye REAL DEFAULT 0");
  }
  if (!columnNames.includes("son_durum")) {
    db.exec("ALTER TABLE customers ADD COLUMN son_durum REAL DEFAULT 0");
  }
  if (!columnNames.includes("toplam_risk")) {
    db.exec("ALTER TABLE customers ADD COLUMN toplam_risk REAL DEFAULT 0");
  }
  if (!columnNames.includes("source")) {
    db.exec("ALTER TABLE customers ADD COLUMN source TEXT DEFAULT 'yakit'");
  }
  if (!columnNames.includes("raw_data")) {
    db.exec("ALTER TABLE customers ADD COLUMN raw_data TEXT");
  }

  ensureTelegramAccessColumn(db);
  ensureMarketIceColumns(db);
  ensureAracColumns(db);
  ensurePostaColumns(db);
  ensureTemplateMetaColumns(db);

  // Default template
  const templateCount = db.prepare("SELECT COUNT(*) as count FROM templates").get() as { count: number };
  if (templateCount.count === 0) {
    db.prepare(
      "INSERT INTO templates (name, body) VALUES (?, ?)"
    ).run(
      "Borç Hatırlatma",
      "Sayın {isim}, {tutar} TL tutarında ödenmemiş borcunuz bulunmaktadır. Ödemenizi en kısa sürede yapmanızı rica ederiz. İyi günler."
    );
    db.prepare(
      "INSERT INTO templates (name, body) VALUES (?, ?)"
    ).run(
      "Vadesi Geçmiş Borç",
      "Sayın {isim}, vadesi geçmiş {vadeli_borc} TL tutarında borcunuz bulunmaktadır. Toplam borcunuz: {tutar} TL. Lütfen en kısa sürede ödemenizi yapınız."
    );
    db.prepare(
      "INSERT INTO templates (name, body) VALUES (?, ?)"
    ).run(
      "Yakıtta İndirim Fırsatı",
      "Sayın {isim}, değerli müşterimiz olarak sizlere özel yakıt alımlarınızda indirim fırsatı sunuyoruz! Kampanya detayları ve avantajlı fiyatlar için istasyonumuza bekleriz. İyi günler."
    );
    db.prepare(
      "INSERT INTO templates (name, body) VALUES (?, ?)"
    ).run(
      "Zam Öncesi Hatırlatma",
      "Sayın {isim}, önümüzdeki günlerde yakıt fiyatlarına zam gelmesi beklenmektedir. Zam öncesi avantajlı fiyatlardan yararlanmak için istasyonumuza bekleriz. İyi günler."
    );
  }
}

export default getDb;

// Telegram botuna erişim izni. Eskiden bota yazan herkes otomatik abone olup her
// şeye ulaşıyordu; artık yeni yazan kişi onay bekler (allowed = 0) ve yalnız
// Ayarlar'dan erişimi açılan kişiler botu kullanabilir. `enabled` artık yalnız
// "otomatik raporları alsın mı" anlamına gelir.
// Sütun eklenirken mevcut abonelerin erişimi açık bırakılır ki güncellemeyle
// patron dahil herkes bir anda kilitlenmesin; tanınmayanlar Ayarlar'dan kapatılır.
// Telegram botu (telegram-bot.mjs) aynı DB'yi Next'ten önce açabildiği için aynı
// geçişi kendisi de yapar; ikisi yarışırsa "duplicate column" hatası yutulur.
// Zam Tahmini: ICE kaynakları sonradan eklendi — motorin (ICE Low Sulphur Gasoil) ve benzin
// (ICE Premium Unleaded 10ppm FOB Med), $/ton.
function ensureMarketIceColumns(db: Database.Database): void {
  const cols = db.prepare("PRAGMA table_info(market_prices)").all() as { name: string }[];
  for (const [name, type] of [
    ["ice", "REAL"],
    ["ice_kontrat", "TEXT"],
    ["med", "REAL"],
    ["med_kontrat", "TEXT"],
    // 1: o günün değeri ön tahmin (Akdeniz kapanışı henüz yayınlanmadı)
    ["ice_tahmini", "INTEGER"],
    ["med_tahmini", "INTEGER"],
  ]) {
    if (cols.some((c) => c.name === name)) continue;
    try {
      db.exec(`ALTER TABLE market_prices ADD COLUMN ${name} ${type}`);
    } catch (err) {
      if (!(err instanceof Error && /duplicate column/i.test(err.message))) throw err;
    }
  }
}

// Şirket Araçları: araç sınıfı (bakım aralıkları için), elle girilen aylık km ve araca özel
// bakım aralıkları (JSON). Personel kayıtlarında boş kalır.
function ensureAracColumns(db: Database.Database): void {
  const cols = db.prepare("PRAGMA table_info(belge_varliklar)").all() as { name: string }[];
  for (const [name, type] of [
    ["sinif", "TEXT NOT NULL DEFAULT 'binek'"],
    ["aylik_km", "INTEGER"],
    ["bakim_ayar", "TEXT NOT NULL DEFAULT '{}'"],
  ]) {
    if (cols.some((c) => c.name === name)) continue;
    try {
      db.exec(`ALTER TABLE belge_varliklar ADD COLUMN ${name} ${type}`);
    } catch (err) {
      if (!(err instanceof Error && /duplicate column/i.test(err.message))) throw err;
    }
  }
}

// Mesaj şablonlarının Meta (WhatsApp resmi API) onay bilgileri.
function ensureTemplateMetaColumns(db: Database.Database): void {
  const cols = db.prepare("PRAGMA table_info(templates)").all() as { name: string }[];
  for (const [name, type] of [
    ["meta_name", "TEXT"], // Meta'daki şablon adı (küçük harf, alt çizgi)
    ["meta_id", "TEXT"],
    ["meta_status", "TEXT"], // PENDING | APPROVED | REJECTED | PAUSED | DISABLED ...
    ["meta_category", "TEXT"], // UTILITY | MARKETING
    ["meta_reason", "TEXT"], // red gerekçesi
    ["meta_body", "TEXT"], // Meta'ya gönderilen metin ({{1}} biçiminde)
    ["meta_source", "TEXT"], // gönderildiği andaki portal metni (değişiklik tespiti)
    ["meta_keys", "TEXT"], // JSON: {{1}}, {{2}}… sırasıyla portal değişken adları
    ["meta_header", "INTEGER NOT NULL DEFAULT 0"], // logo başlığı var mı
    ["meta_updated_at", "TEXT"],
  ]) {
    if (cols.some((c) => c.name === name)) continue;
    try {
      db.exec(`ALTER TABLE templates ADD COLUMN ${name} ${type}`);
    } catch (err) {
      if (!(err instanceof Error && /duplicate column/i.test(err.message))) throw err;
    }
  }
}

// Önemli Postalar: sonradan eklenen sütunlar.
function ensurePostaColumns(db: Database.Database): void {
  const cols = db.prepare("PRAGMA table_info(posta_mesajlar)").all() as { name: string }[];
  for (const [name, type] of [["toplu", "INTEGER NOT NULL DEFAULT 0"]]) {
    if (cols.some((c) => c.name === name)) continue;
    try {
      db.exec(`ALTER TABLE posta_mesajlar ADD COLUMN ${name} ${type}`);
    } catch (err) {
      if (!(err instanceof Error && /duplicate column/i.test(err.message))) throw err;
    }
  }
}

export function ensureTelegramAccessColumn(db: Database.Database): void {
  const cols = db.prepare("PRAGMA table_info(telegram_chats)").all() as { name: string }[];
  if (cols.some((c) => c.name === "allowed")) return;
  try {
    db.transaction(() => {
      db.exec("ALTER TABLE telegram_chats ADD COLUMN allowed INTEGER NOT NULL DEFAULT 0");
      db.exec("UPDATE telegram_chats SET allowed = 1");
    })();
  } catch (err) {
    if (!(err instanceof Error && /duplicate column/i.test(err.message))) throw err;
  }
}
