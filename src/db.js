const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const session = require('express-session');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const DB_PATH = path.join(DATA_DIR, 'fixpro.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function runInTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'technician', 'customer')),
      phone TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      preferred_lang TEXT NOT NULL DEFAULT 'tr',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS technicians (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      specialty TEXT NOT NULL,
      experience_years INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      address TEXT DEFAULT '',
      company_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      device_type TEXT NOT NULL,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      serial_number TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS service_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      device_id INTEGER NOT NULL,
      technician_id INTEGER,
      issue_description TEXT NOT NULL,
      photos_json TEXT NOT NULL DEFAULT '[]',
      repair_photos_json TEXT NOT NULL DEFAULT '[]',
      checklist_json TEXT NOT NULL DEFAULT '{}',
      approval_status TEXT NOT NULL DEFAULT 'pending' CHECK(approval_status IN ('pending', 'accepted', 'rejected')),
      rejection_reason TEXT DEFAULT '',
      service_status TEXT NOT NULL DEFAULT 'waiting' CHECK(service_status IN ('waiting', 'inspecting', 'waiting_parts', 'repairing', 'completed', 'delivered')),
      estimated_fee REAL NOT NULL DEFAULT 0,
      final_fee REAL NOT NULL DEFAULT 0,
      quote_approval TEXT NOT NULL DEFAULT 'none' CHECK(quote_approval IN ('none', 'waiting_customer', 'approved', 'declined')),
      warranty_months INTEGER NOT NULL DEFAULT 3,
      estimated_delivery TEXT DEFAULT '',
      delivery_method TEXT NOT NULL DEFAULT 'dropoff' CHECK(delivery_method IN ('dropoff', 'cargo')),
      cargo_company TEXT DEFAULT '',
      cargo_tracking_no TEXT DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 0,
      review_comment TEXT DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low', 'normal', 'high', 'urgent')),
      admin_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
      FOREIGN KEY (technician_id) REFERENCES technicians(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_request_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid', 'partial', 'paid')),
      payment_method TEXT NOT NULL DEFAULT 'cash' CHECK(payment_method IN ('cash', 'card', 'bank_transfer', 'online')),
      card_last4 TEXT DEFAULT '',
      card_brand TEXT DEFAULT '',
      paid_at TEXT,
      notes TEXT DEFAULT '',
      recorded_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (service_request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
      FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS service_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_request_id INTEGER NOT NULL,
      changed_by INTEGER,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (service_request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expires INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parts_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 3,
      unit_price REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_request_id INTEGER NOT NULL,
      part_id INTEGER,
      item_type TEXT NOT NULL CHECK(item_type IN ('part', 'labor')),
      description TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (service_request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (part_id) REFERENCES parts_inventory(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS service_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_request_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (service_request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      message_key TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

function hasColumn(tableName, colName) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === colName);
}

function migrateSchema() {
  if (!hasColumn('service_requests', 'quote_approval')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN quote_approval TEXT NOT NULL DEFAULT 'none'");
  }
  if (!hasColumn('service_requests', 'repair_photos_json')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN repair_photos_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!hasColumn('service_requests', 'checklist_json')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN checklist_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!hasColumn('service_requests', 'warranty_months')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN warranty_months INTEGER NOT NULL DEFAULT 3");
  }
  if (!hasColumn('service_requests', 'estimated_delivery')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN estimated_delivery TEXT DEFAULT ''");
  }
  if (!hasColumn('service_requests', 'delivery_method')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN delivery_method TEXT NOT NULL DEFAULT 'dropoff'");
  }
  if (!hasColumn('service_requests', 'cargo_company')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN cargo_company TEXT DEFAULT ''");
  }
  if (!hasColumn('service_requests', 'cargo_tracking_no')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN cargo_tracking_no TEXT DEFAULT ''");
  }
  if (!hasColumn('service_requests', 'rating')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN rating INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasColumn('service_requests', 'review_comment')) {
    db.exec("ALTER TABLE service_requests ADD COLUMN review_comment TEXT DEFAULT ''");
  }
  if (!hasColumn('service_items', 'part_id')) {
    db.exec("ALTER TABLE service_items ADD COLUMN part_id INTEGER");
  }
  if (!hasColumn('payments', 'card_last4')) {
    db.exec("ALTER TABLE payments ADD COLUMN card_last4 TEXT DEFAULT ''");
  }
  if (!hasColumn('payments', 'card_brand')) {
    db.exec("ALTER TABLE payments ADD COLUMN card_brand TEXT DEFAULT ''");
  }
  db.prepare("UPDATE payments SET card_last4 = '4242', card_brand = 'Visa' WHERE payment_method = 'card' AND (card_last4 IS NULL OR card_last4 = '')").run();

  const invCount = db.prepare('SELECT COUNT(*) AS count FROM parts_inventory').get().count;
  if (invCount === 0) {
    const insPart = db.prepare('INSERT INTO parts_inventory (sku, name, stock_qty, min_stock, unit_price) VALUES (?, ?, ?, ?, ?)');
    insPart.run('PRT-CD3217', 'USB-C Güç Kontrol Entegresi (CD3217)', 6, 3, 2800);
    insPart.run('PRT-BAT-MBP14', 'MacBook Pro 14 Orijinal Batarya', 2, 3, 4500);
    insPart.run('PRT-SSD-1TB', '1TB NVMe M.2 SSD (Gen4)', 8, 3, 2450);
    insPart.run('PRT-THERMAL', 'Yüksek İletkenlikli Termal Macun & Ped Seti', 12, 4, 650);
    insPart.run('PRT-S24U-SCR', 'Galaxy S24 Ultra Orijinal AMOLED Ekran', 1, 2, 6800);
  }

  db.prepare("UPDATE service_requests SET rating = 5, review_comment = 'Çok hızlı ve temiz işçilik, bilgisayarım ilk günkü gibi çalışıyor.' WHERE tracking_number = 'FXP-2026-1003' AND rating = 0").run();

  const notifCount = db.prepare('SELECT COUNT(*) AS count FROM notifications').get().count;
  if (notifCount === 0) {
    const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    const cust1 = db.prepare("SELECT id FROM users WHERE email = 'ali@example.com'").get();
    const tech1 = db.prepare("SELECT id FROM users WHERE email = 'ahmet@fixpro.local'").get();
    const insNotif = db.prepare('INSERT INTO notifications (user_id, message_key, meta_json) VALUES (?, ?, ?)');
    if (admin) insNotif.run(admin.id, 'notif.newRequest', JSON.stringify({ code: 'FXP-2026-1006' }));
    if (cust1) insNotif.run(cust1.id, 'notif.newMessage', JSON.stringify({ code: 'FXP-2026-1001' }));
    if (cust1) insNotif.run(cust1.id, 'notif.readyPickup', JSON.stringify({ code: 'FXP-2026-1004' }));
    if (tech1) insNotif.run(tech1.id, 'notif.jobAssigned', JSON.stringify({ code: 'FXP-2026-1001' }));
  }

  const itemsCount = db.prepare('SELECT COUNT(*) AS count FROM service_items').get().count;
  if (itemsCount === 0) {
    const r1 = db.prepare("SELECT id FROM service_requests WHERE tracking_number = 'FXP-2026-1001'").get();
    const r3 = db.prepare("SELECT id FROM service_requests WHERE tracking_number = 'FXP-2026-1003'").get();
    const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    const cust1 = db.prepare("SELECT id FROM users WHERE email = 'ali@example.com'").get();
    const tech1 = db.prepare("SELECT id FROM users WHERE email = 'ahmet@fixpro.local'").get();

    if (r1 && admin) {
      db.prepare("INSERT INTO service_items (service_request_id, item_type, description, quantity, unit_price, created_by) VALUES (?, 'part', 'USB-C Güç Kontrol Entegresi (CD3217)', 1, 2800, ?)").run(r1.id, admin.id);
      db.prepare("INSERT INTO service_items (service_request_id, item_type, description, quantity, unit_price, created_by) VALUES (?, 'labor', 'Mikro Lehimleme & Anakart Onarım İşçiliği', 1, 1400, ?)").run(r1.id, admin.id);
      db.prepare("UPDATE service_requests SET estimated_delivery = '2026-11-22', warranty_months = 6, checklist_json = ? WHERE id = ?")
        .run(JSON.stringify({ screen_display: true, battery_power: true, ports_connectivity: false, thermal_stress: false, cleaning_assembly: false }), r1.id);
      if (cust1 && tech1) {
        db.prepare("INSERT INTO service_messages (service_request_id, sender_id, message, created_at) VALUES (?, ?, 'Cihazın adaptörünü de çantasıyla bırakmıştım, kontrol edebilir misiniz?', '2026-11-16 09:15:00')").run(r1.id, cust1.id);
        db.prepare("INSERT INTO service_messages (service_request_id, sender_id, message, created_at) VALUES (?, ?, 'Adaptör test edildi, sorunsuz çalışıyor. Entegre değişimi sonrası portları test edeceğiz.', '2026-11-16 11:40:00')").run(r1.id, tech1.id);
      }
    }
    if (r3 && admin) {
      db.prepare("INSERT INTO service_items (service_request_id, item_type, description, quantity, unit_price, created_by) VALUES (?, 'part', 'Yüksek İletkenlikli Termal Macun & Ped Seti', 1, 650, ?)").run(r3.id, admin.id);
      db.prepare("INSERT INTO service_items (service_request_id, item_type, description, quantity, unit_price, created_by) VALUES (?, 'labor', 'Soğutma Bloğu Temizliği & Stres Testi', 1, 1200, ?)").run(r3.id, admin.id);
      db.prepare("UPDATE service_requests SET warranty_months = 3, checklist_json = ? WHERE id = ?")
        .run(JSON.stringify({ screen_display: true, battery_power: true, ports_connectivity: true, thermal_stress: true, cleaning_assembly: true }), r3.id);
    }
  }
}

function generateTrackingNumber() {
  const year = new Date().getFullYear();
  for (let i = 0; i < 10; i += 1) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const code = `FXP-${year}-${num}`;
    const exists = db.prepare('SELECT id FROM service_requests WHERE tracking_number = ?').get(code);
    if (!exists) return code;
  }
  return `FXP-${year}-${Date.now().toString().slice(-6)}`;
}

function seedDatabase() {
  const defaultSettings = {
    company_name: 'FIXPRO Teknik Servis',
    support_email: 'destek@fixpro.local',
    support_phone: '+90 (212) 555 01 40',
    address: 'Teknopark Bulvarı No: 42, İstanbul',
    currency: 'TRY',
    diagnostic_fee: '350',
    working_hours: '09:00 - 18:30'
  };

  const upsertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, v);
  }

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return;

  runInTransaction(() => {
    const adminHash = bcrypt.hashSync('Admin123!', 10);
    const techHash = bcrypt.hashSync('Tech123!', 10);
    const custHash = bcrypt.hashSync('Cust123!', 10);

    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role, phone, is_active, preferred_lang)
      VALUES (?, ?, ?, ?, ?, 1, 'tr')
    `);

    const adminId = insertUser.run('Sistem Yöneticisi', 'admin@fixpro.local', adminHash, 'admin', '+90 532 100 00 01').lastInsertRowid;

    const techUser1 = insertUser.run('Ahmet Kaya', 'ahmet@fixpro.local', techHash, 'technician', '+90 532 200 00 11').lastInsertRowid;
    const techUser2 = insertUser.run('Zeynep Demir', 'zeynep@fixpro.local', techHash, 'technician', '+90 532 200 00 22').lastInsertRowid;
    const techUser3 = insertUser.run('Murat Aydın', 'murat@fixpro.local', techHash, 'technician', '+90 532 200 00 33').lastInsertRowid;

    const insertTech = db.prepare(`
      INSERT INTO technicians (user_id, specialty, experience_years, status, notes)
      VALUES (?, ?, ?, ?, ?)
    `);
    const tech1 = insertTech.run(techUser1, 'Anakart & Dizüstü Onarımı', 7, 'active', 'BGA lehimleme ve güç devresi uzmanı').lastInsertRowid;
    const tech2 = insertTech.run(techUser2, 'Mobil Cihaz & Ekran Değişimi', 5, 'active', 'Apple ve Samsung sertifikalı teknisyen').lastInsertRowid;
    const tech3 = insertTech.run(techUser3, 'Masaüstü, Monitör & Yazıcı', 4, 'active', 'Güç kaynağı ve panel onarımı').lastInsertRowid;

    const custUser1 = insertUser.run('Ali Yılmaz', 'ali@example.com', custHash, 'customer', '+90 533 300 00 01').lastInsertRowid;
    const custUser2 = insertUser.run('Elif Şahin', 'elif@example.com', custHash, 'customer', '+90 533 300 00 02').lastInsertRowid;
    const custUser3 = insertUser.run('Can Öztürk', 'can@example.com', custHash, 'customer', '+90 533 300 00 03').lastInsertRowid;

    const insertCust = db.prepare(`
      INSERT INTO customers (user_id, address, company_name)
      VALUES (?, ?, ?)
    `);
    const cust1 = insertCust.run(custUser1, 'Kadıköy, İstanbul', 'Yılmaz Mimarlık').lastInsertRowid;
    const cust2 = insertCust.run(custUser2, 'Çankaya, Ankara', '').lastInsertRowid;
    const cust3 = insertCust.run(custUser3, 'Bornova, İzmir', 'Öztürk Ajans').lastInsertRowid;

    const insertDevice = db.prepare(`
      INSERT INTO devices (customer_id, device_type, brand, model, serial_number)
      VALUES (?, ?, ?, ?, ?)
    `);
    const dev1 = insertDevice.run(cust1, 'laptop', 'Apple', 'MacBook Pro 14 M3', 'C02YM4K8MD6R').lastInsertRowid;
    const dev2 = insertDevice.run(cust1, 'monitor', 'Dell', 'UltraSharp U2723QE', 'CN0D92X17426').lastInsertRowid;
    const dev3 = insertDevice.run(cust2, 'smartphone', 'Samsung', 'Galaxy S24 Ultra', 'R5CW80291KL').lastInsertRowid;
    const dev4 = insertDevice.run(cust2, 'laptop', 'Lenovo', 'ThinkPad X1 Carbon Gen 11', 'PF4A91XZ').lastInsertRowid;
    const dev5 = insertDevice.run(cust3, 'desktop', 'ASUS', 'ROG Strix G16', 'N9NRKD04512').lastInsertRowid;
    const dev6 = insertDevice.run(cust3, 'printer', 'HP', 'LaserJet Pro M404dn', 'VNC3K18492').lastInsertRowid;

    const insertReq = db.prepare(`
      INSERT INTO service_requests (
        tracking_number, customer_id, device_id, technician_id,
        issue_description, photos_json, approval_status, rejection_reason,
        service_status, estimated_fee, final_fee, priority, admin_notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const req1 = insertReq.run(
      'FXP-2026-1001', cust1, dev1, tech1,
      'Cihaz şarj olmuyor ve USB-C portlarından güç almıyor. Adaptör sağlam kontrol edildi.',
      'accepted', '', 'repairing', 4200, 4200, 'high', 'Güç kontrol entegresi değişimi onaylandı.',
      '2026-11-15 10:15:00', '2026-11-19 14:30:00'
    ).lastInsertRowid;

    const req2 = insertReq.run(
      'FXP-2026-1002', cust2, dev3, tech2,
      'Düşme sonrası ekranın alt kısmında dikey çizgiler ve dokunmatik kaybı oluştu.',
      'accepted', '', 'waiting_parts', 6800, 6800, 'normal', 'Orijinal AMOLED ekran siparişi verildi.',
      '2026-11-16 11:40:00', '2026-11-19 09:20:00'
    ).lastInsertRowid;

    const req3 = insertReq.run(
      'FXP-2026-1003', cust3, dev5, tech1,
      'Yüksek yük altında sistem kapanıyor, fanlardan yüksek ses geliyor ve aşırı ısınıyor.',
      'accepted', '', 'delivered', 1850, 1850, 'normal', 'Termal macun yenilendi ve fan bakımı tamamlandı.',
      '2026-11-08 09:00:00', '2026-11-14 17:10:00'
    ).lastInsertRowid;

    const req4 = insertReq.run(
      'FXP-2026-1004', cust1, dev2, tech3,
      'Monitör açıldıktan 5 dakika sonra arka aydınlatma sönüyor.',
      'accepted', '', 'completed', 2600, 2600, 'normal', 'LED sürücü kartı onarıldı, 24 saat testten geçti.',
      '2026-11-12 13:25:00', '2026-11-18 16:00:00'
    ).lastInsertRowid;

    const req5 = insertReq.run(
      'FXP-2026-1005', cust2, dev4, tech3,
      'Klavyede bazı tuşlar basmıyor, batarya şişmesi şüphesi var.',
      'accepted', '', 'inspecting', 2200, 0, 'urgent', 'Öncelikli kontrol için atandı.',
      '2026-11-19 15:10:00', '2026-11-20 09:45:00'
    ).lastInsertRowid;

    const req6 = insertReq.run(
      'FXP-2026-1006', cust3, dev6, null,
      'Yazıcı kağıt çekmiyor ve sürekli kağıt sıkışma uyarısı veriyor.',
      'pending', '', 'waiting', 0, 0, 'low', '',
      '2026-11-20 10:05:00', '2026-11-20 10:05:00'
    ).lastInsertRowid;

    const insertHist = db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    insertHist.run(req1, custUser1, null, 'waiting', 'Servis talebi oluşturuldu.', '2026-11-15 10:15:00');
    insertHist.run(req1, adminId, 'waiting', 'inspecting', 'Talep onaylandı ve teknisyen Ahmet Kaya atandı.', '2026-11-15 14:00:00');
    insertHist.run(req1, techUser1, 'inspecting', 'repairing', 'USB-C kontrol çipinde kısa devre tespit edildi, onarım başladı.', '2026-11-19 14:30:00');

    insertHist.run(req2, custUser2, null, 'waiting', 'Servis talebi oluşturuldu.', '2026-11-16 11:40:00');
    insertHist.run(req2, adminId, 'waiting', 'inspecting', 'Talep kabul edildi, teknisyen Zeynep Demir atandı.', '2026-11-16 15:20:00');
    insertHist.run(req2, techUser2, 'inspecting', 'waiting_parts', 'Ekran değişimi gerekiyor, yedek parça bekleniyor.', '2026-11-19 09:20:00');

    insertHist.run(req3, custUser3, null, 'waiting', 'Servis talebi oluşturuldu.', '2026-11-08 09:00:00');
    insertHist.run(req3, techUser1, 'waiting', 'inspecting', 'Soğutma bloğu ve termal testler başlatıldı.', '2026-11-09 10:30:00');
    insertHist.run(req3, techUser1, 'inspecting', 'repairing', 'Soğutma fanı temizlendi ve termal macun uygulandı.', '2026-11-11 11:00:00');
    insertHist.run(req3, techUser1, 'repairing', 'completed', 'Stres testi başarıyla tamamlandı.', '2026-11-12 16:40:00');
    insertHist.run(req3, techUser1, 'completed', 'delivered', 'Cihaz müşteriye teslim edildi.', '2026-11-14 17:10:00');

    insertHist.run(req4, custUser1, null, 'waiting', 'Servis talebi oluşturuldu.', '2026-11-12 13:25:00');
    insertHist.run(req4, techUser3, 'waiting', 'repairing', 'Güç ve LED sürücü devresi onarılıyor.', '2026-11-14 11:15:00');
    insertHist.run(req4, techUser3, 'repairing', 'completed', 'Onarım tamamlandı, teslimata hazır.', '2026-11-18 16:00:00');

    insertHist.run(req5, custUser2, null, 'waiting', 'Servis talebi oluşturuldu.', '2026-11-19 15:10:00');
    insertHist.run(req5, techUser3, 'waiting', 'inspecting', 'Batarya ve klavye modülü inceleniyor.', '2026-11-20 09:45:00');

    insertHist.run(req6, custUser3, null, 'waiting', 'Servis talebi oluşturuldu.', '2026-11-20 10:05:00');

    const insertPay = db.prepare(`
      INSERT INTO payments (service_request_id, customer_id, amount, payment_status, payment_method, paid_at, notes, recorded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertPay.run(req1, cust1, 2000, 'partial', 'card', '2026-11-16 10:00:00', 'Ön parça avansı alındı.', adminId, '2026-11-16 10:00:00');
    insertPay.run(req2, cust2, 0, 'unpaid', 'cash', null, 'Parça değişimi sonrası tahsil edilecek.', adminId, '2026-11-16 15:30:00');
    insertPay.run(req3, cust3, 1850, 'paid', 'bank_transfer', '2026-11-14 16:50:00', 'Teslimat öncesi tam ödeme alındı.', adminId, '2026-11-14 16:50:00');
    insertPay.run(req4, cust1, 2600, 'paid', 'card', '2026-11-18 16:30:00', 'Kredi kartı ile ödendi.', adminId, '2026-11-18 16:30:00');
    insertPay.run(req5, cust2, 0, 'unpaid', 'cash', null, '', adminId, '2026-11-19 15:10:00');
    insertPay.run(req6, cust3, 0, 'unpaid', 'cash', null, '', adminId, '2026-11-20 10:05:00');
  });
}

class SQLiteSessionStore extends session.Store {
  get(sid, callback) {
    try {
      const now = Date.now();
      const row = db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?').get(sid);
      if (!row) return callback(null, null);
      if (row.expires < now) {
        db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(row.sess));
    } catch (err) {
      return callback(err);
    }
  }

  set(sid, sess, callback) {
    try {
      const maxAge = sess?.cookie?.maxAge || 86400000;
      const expires = Date.now() + maxAge;
      const json = JSON.stringify(sess);
      db.prepare(`
        INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires
      `).run(sid, json, expires);
      callback && callback(null);
    } catch (err) {
      callback && callback(err);
    }
  }

  destroy(sid, callback) {
    try {
      db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      callback && callback(null);
    } catch (err) {
      callback && callback(err);
    }
  }

  touch(sid, sess, callback) {
    this.set(sid, sess, callback);
  }
}

initSchema();
migrateSchema();
seedDatabase();

module.exports = {
  db,
  DATA_DIR,
  UPLOADS_DIR,
  runInTransaction,
  generateTrackingNumber,
  SQLiteSessionStore
};
