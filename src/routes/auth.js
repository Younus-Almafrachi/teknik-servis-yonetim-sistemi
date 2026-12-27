const express = require('express');
const bcrypt = require('bcryptjs');
const { db, runInTransaction } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { isValidEmail, cleanStr, LANGUAGES } = require('../utils/constants');

const router = express.Router();

function loadUserProfile(userId) {
  const user = db.prepare(`
    SELECT id, full_name, email, role, phone, is_active, preferred_lang, created_at
    FROM users WHERE id = ?
  `).get(userId);
  if (!user) return null;
  if (user.role === 'customer') {
    const cust = db.prepare('SELECT id, address, company_name FROM customers WHERE user_id = ?').get(user.id);
    if (cust) {
      user.customer_id = cust.id;
      user.address = cust.address;
      user.company_name = cust.company_name;
    }
  } else if (user.role === 'technician') {
    const tech = db.prepare('SELECT id, specialty, experience_years, status FROM technicians WHERE user_id = ?').get(user.id);
    if (tech) {
      user.technician_id = tech.id;
      user.specialty = tech.specialty;
      user.experience_years = tech.experience_years;
      user.tech_status = tech.status;
    }
  }
  return user;
}

router.get('/me', (req, res) => {
  return res.json({ user: req.user || null });
});

router.post('/register', (req, res) => {
  const fullName = cleanStr(req.body.full_name, 120);
  const email = cleanStr(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const phone = cleanStr(req.body.phone, 40);
  const address = cleanStr(req.body.address, 250);
  const companyName = cleanStr(req.body.company_name, 120);
  const preferredLang = LANGUAGES.includes(req.body.preferred_lang) ? req.body.preferred_lang : 'tr';

  if (fullName.length < 2) {
    return res.status(400).json({ errorCode: 'INVALID_FULL_NAME' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ errorCode: 'INVALID_EMAIL' });
  }
  if (password.length < 6) {
    return res.status(400).json({ errorCode: 'PASSWORD_TOO_SHORT' });
  }
  if (phone.length < 6) {
    return res.status(400).json({ errorCode: 'INVALID_PHONE' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ errorCode: 'EMAIL_EXISTS' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);

  const userId = runInTransaction(() => {
    const uRes = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role, phone, is_active, preferred_lang)
      VALUES (?, ?, ?, 'customer', ?, 1, ?)
    `).run(fullName, email, passwordHash, phone, preferredLang);
    const id = Number(uRes.lastInsertRowid);
    db.prepare(`
      INSERT INTO customers (user_id, address, company_name)
      VALUES (?, ?, ?)
    `).run(id, address, companyName);
    return id;
  });

  req.session.userId = userId;
  const user = loadUserProfile(userId);
  return res.status(201).json({ user });
});

router.post('/login', (req, res) => {
  const email = cleanStr(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ errorCode: 'INVALID_CREDENTIALS' });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
    return res.status(401).json({ errorCode: 'INVALID_CREDENTIALS' });
  }

  if (!userRow.is_active) {
    return res.status(403).json({ errorCode: 'ACCOUNT_INACTIVE' });
  }

  if (userRow.role === 'technician') {
    const tech = db.prepare('SELECT status FROM technicians WHERE user_id = ?').get(userRow.id);
    if (!tech || tech.status !== 'active') {
      return res.status(403).json({ errorCode: 'ACCOUNT_INACTIVE' });
    }
  }

  req.session.userId = userRow.id;
  const user = loadUserProfile(userRow.id);
  return res.json({ user });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('fixpro.sid');
    return res.json({ ok: true });
  });
});

router.put('/profile', requireAuth, (req, res) => {
  const fullName = cleanStr(req.body.full_name, 120);
  const phone = cleanStr(req.body.phone, 40);
  const address = cleanStr(req.body.address, 250);
  const companyName = cleanStr(req.body.company_name, 120);

  if (fullName.length < 2) {
    return res.status(400).json({ errorCode: 'INVALID_FULL_NAME' });
  }

  runInTransaction(() => {
    db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(fullName, phone, req.user.id);
    if (req.user.role === 'customer') {
      db.prepare('UPDATE customers SET address = ?, company_name = ? WHERE user_id = ?').run(address, companyName, req.user.id);
    }
  });

  return res.json({ user: loadUserProfile(req.user.id) });
});

router.put('/password', requireAuth, (req, res) => {
  const currentPassword = typeof req.body.current_password === 'string' ? req.body.current_password : '';
  const newPassword = typeof req.body.new_password === 'string' ? req.body.new_password : '';

  if (newPassword.length < 6) {
    return res.status(400).json({ errorCode: 'PASSWORD_TOO_SHORT' });
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !bcrypt.compareSync(currentPassword, row.password_hash)) {
    return res.status(400).json({ errorCode: 'WRONG_CURRENT_PASSWORD' });
  }

  const nextHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, req.user.id);
  return res.json({ ok: true });
});

router.put('/language', (req, res) => {
  const lang = req.body.lang;
  if (!LANGUAGES.includes(lang)) {
    return res.status(400).json({ errorCode: 'INVALID_LANGUAGE' });
  }
  if (req.user) {
    db.prepare('UPDATE users SET preferred_lang = ? WHERE id = ?').run(lang, req.user.id);
  }
  return res.json({ ok: true, lang });
});

router.get('/notifications', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT id, message_key, meta_json, is_read, created_at
    FROM notifications
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 20
  `).all(req.user.id);
  const notifications = rows.map((r) => {
    let meta = {};
    try { meta = JSON.parse(r.meta_json || '{}'); } catch { meta = {}; }
    return { ...r, meta };
  });
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  return res.json({ notifications, unreadCount });
});

router.put('/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  return res.json({ ok: true });
});

module.exports = router;
