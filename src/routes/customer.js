const fs = require('fs');
const path = require('path');
const express = require('express');
const { db, UPLOADS_DIR, runInTransaction, generateTrackingNumber } = require('../db');
const { requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { DEVICE_TYPES, cleanStr, toNonNegativeNumber } = require('../utils/constants');
const {
  REQUEST_SELECT_SQL,
  formatRequestRow,
  getRequestHistory,
  getRequestPayments,
  getRequestItems,
  getRequestMessages,
  createNotification,
  notifyAdmins
} = require('../utils/queries');

const router = express.Router();
router.use(requireRole('customer'));

function cleanupUploadedFiles(files) {
  if (!Array.isArray(files)) return;
  for (const f of files) {
    const p = path.join(UPLOADS_DIR, path.basename(f.filename));
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
    }
  }
}

router.get('/requests', (req, res) => {
  const rows = db.prepare(`
    ${REQUEST_SELECT_SQL}
    WHERE sr.customer_id = ?
    ORDER BY sr.created_at DESC, sr.id DESC
  `).all(req.user.customer_id);

  const requests = rows.map(formatRequestRow);
  const stats = {
    total: requests.length,
    active: requests.filter((r) => r.approval_status !== 'rejected' && !['completed', 'delivered'].includes(r.service_status)).length,
    completed: requests.filter((r) => ['completed', 'delivered'].includes(r.service_status)).length,
    totalPaid: requests.reduce((sum, r) => sum + Number(r.paid_amount || 0), 0),
    remainingBalance: requests.reduce((sum, r) => sum + (r.approval_status === 'rejected' ? 0 : Number(r.remaining_amount || 0)), 0)
  };

  return res.json({ requests, stats });
});

router.get('/requests/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const row = db.prepare(`
    ${REQUEST_SELECT_SQL}
    WHERE sr.id = ? AND sr.customer_id = ?
  `).get(id, req.user.customer_id);

  if (!row) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }

  return res.json({
    request: formatRequestRow(row),
    history: getRequestHistory(id),
    payments: getRequestPayments(id),
    items: getRequestItems(id),
    messages: getRequestMessages(id)
  });
});

router.post('/requests', (req, res) => {
  upload.array('photos', 5)(req, res, (uploadErr) => {
    if (uploadErr) {
      if (uploadErr.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ errorCode: 'FILE_TOO_LARGE' });
      }
      if (uploadErr.code === 'LIMIT_FILE_COUNT' || uploadErr.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ errorCode: 'TOO_MANY_FILES' });
      }
      if (uploadErr.code === 'INVALID_FILE_TYPE') {
        return res.status(400).json({ errorCode: 'INVALID_FILE_TYPE' });
      }
      return res.status(400).json({ errorCode: 'UPLOAD_FAILED' });
    }

    const deviceType = cleanStr(req.body.device_type, 40);
    const brand = cleanStr(req.body.brand, 80);
    const model = cleanStr(req.body.model, 100);
    const serialNumber = cleanStr(req.body.serial_number, 80);
    const issueDescription = cleanStr(req.body.issue_description, 2000);
    const deliveryMethod = req.body.delivery_method === 'cargo' ? 'cargo' : 'dropoff';
    const cargoCompany = deliveryMethod === 'cargo' ? cleanStr(req.body.cargo_company, 80) : '';
    const cargoTrackingNo = deliveryMethod === 'cargo' ? cleanStr(req.body.cargo_tracking_no, 80) : '';

    if (!DEVICE_TYPES.includes(deviceType) || brand.length < 1 || model.length < 1 || issueDescription.length < 5) {
      cleanupUploadedFiles(req.files);
      return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
    }

    const photoNames = (req.files || []).map((f) => path.basename(f.filename));
    const trackingNumber = generateTrackingNumber();

    const diagnosticSetting = db.prepare("SELECT value FROM settings WHERE key = 'diagnostic_fee'").get();
    const initialEstimate = Number(diagnosticSetting?.value || 0);

    const requestId = runInTransaction(() => {
      const devRes = db.prepare(`
        INSERT INTO devices (customer_id, device_type, brand, model, serial_number)
        VALUES (?, ?, ?, ?, ?)
      `).run(req.user.customer_id, deviceType, brand, model, serialNumber);
      const deviceId = Number(devRes.lastInsertRowid);

      const reqRes = db.prepare(`
        INSERT INTO service_requests (
          tracking_number, customer_id, device_id, technician_id,
          issue_description, photos_json, approval_status, service_status,
          estimated_fee, final_fee, delivery_method, cargo_company, cargo_tracking_no, priority
        ) VALUES (?, ?, ?, NULL, ?, ?, 'pending', 'waiting', ?, 0, ?, ?, ?, 'normal')
      `).run(
        trackingNumber,
        req.user.customer_id,
        deviceId,
        issueDescription,
        JSON.stringify(photoNames),
        Number.isFinite(initialEstimate) ? initialEstimate : 0,
        deliveryMethod,
        cargoCompany,
        cargoTrackingNo
      );
      const createdId = Number(reqRes.lastInsertRowid);

      db.prepare(`
        INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
        VALUES (?, ?, NULL, 'waiting', 'Müşteri tarafından servis talebi oluşturuldu.')
      `).run(createdId, req.user.id);

      db.prepare(`
        INSERT INTO payments (service_request_id, customer_id, amount, payment_status, payment_method, notes)
        VALUES (?, ?, 0, 'unpaid', 'cash', '')
      `).run(createdId, req.user.customer_id);

      return createdId;
    });

    notifyAdmins('notif.newRequest', { code: trackingNumber });
    const created = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(requestId);
    return res.status(201).json({ request: formatRequestRow(created) });
  });
});

function detectCardBrand(digits) {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return 'Mastercard';
  if (/^9792/.test(digits)) return 'Troy';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

function isExpiryValid(expiry) {
  const m = /^(\d{2})\/(\d{2})$/.exec(expiry);
  if (!m) return false;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  return year > curYear || (year === curYear && month >= curMonth);
}

router.post('/requests/:id/pay', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const cardHolder = cleanStr(req.body.card_holder, 100);
  const cardDigits = String(req.body.card_number || '').replace(/\D/g, '');
  const expiry = cleanStr(req.body.expiry, 10);
  const cvv = String(req.body.cvv || '').trim();
  const amount = toNonNegativeNumber(req.body.amount, -1);

  if (cardHolder.length < 3 || !/^\d{13,19}$/.test(cardDigits) || !isExpiryValid(expiry) || !/^\d{3,4}$/.test(cvv)) {
    return res.status(400).json({ errorCode: 'INVALID_CARD_DETAILS' });
  }
  if (amount <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_AMOUNT' });
  }

  const row = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ? AND sr.customer_id = ?`).get(id, req.user.customer_id);
  if (!row) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }
  if (row.approval_status === 'rejected') {
    return res.status(400).json({ errorCode: 'INVALID_PAYMENT_FIELDS' });
  }

  const formatted = formatRequestRow(row);
  if (formatted.remaining_amount <= 0 || Math.round(amount * 100) > Math.round(formatted.remaining_amount * 100)) {
    return res.status(400).json({ errorCode: 'AMOUNT_EXCEEDS_REMAINING' });
  }

  const brand = detectCardBrand(cardDigits);
  const last4 = cardDigits.slice(-4);
  const nextRemaining = Math.round((formatted.remaining_amount - amount) * 100) / 100;
  const nextStatus = nextRemaining <= 0 ? 'paid' : 'partial';
  const paidAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

  runInTransaction(() => {
    db.prepare(`
      INSERT INTO payments (
        service_request_id, customer_id, amount, payment_status,
        payment_method, card_last4, card_brand, paid_at, notes, recorded_by
      ) VALUES (?, ?, ?, ?, 'card', ?, ?, ?, ?, ?)
    `).run(id, req.user.customer_id, amount, nextStatus, last4, brand, paidAt, `${brand} •••• ${last4}`, req.user.id);

    db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, req.user.id, row.service_status, row.service_status, `Müşteri tarafından kart ile ödeme yapıldı (${brand} •••• ${last4}).`);
  });

  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  return res.status(201).json({
    request: formatRequestRow(updated),
    payments: getRequestPayments(id),
    history: getRequestHistory(id)
  });
});

router.put('/requests/:id/quote', (req, res) => {
  const id = Number(req.params.id);
  const decision = cleanStr(req.body.decision, 20);
  if (!Number.isInteger(id) || id <= 0 || !['approved', 'declined'].includes(decision)) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }

  const row = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ? AND sr.customer_id = ?`).get(id, req.user.customer_id);
  if (!row) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }
  const formatted = formatRequestRow(row);
  if (row.approval_status === 'rejected' || formatted.effective_fee <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }

  runInTransaction(() => {
    db.prepare("UPDATE service_requests SET quote_approval = ?, updated_at = datetime('now') WHERE id = ?")
      .run(decision, id);
    const note = decision === 'approved'
      ? 'Müşteri tahmini/kesin tamir ücretini onayladı.'
      : 'Müşteri tamir ücretini onaylamadı.';
    db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, req.user.id, row.service_status, row.service_status, note);
  });

  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  return res.json({
    request: formatRequestRow(updated),
    history: getRequestHistory(id)
  });
});

router.post('/requests/:id/messages', (req, res) => {
  const id = Number(req.params.id);
  const message = cleanStr(req.body.message, 600);
  if (!Number.isInteger(id) || id <= 0 || message.length < 2) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  const row = db.prepare(`
    SELECT sr.id, sr.tracking_number, t.user_id AS tech_user_id
    FROM service_requests sr
    LEFT JOIN technicians t ON t.id = sr.technician_id
    WHERE sr.id = ? AND sr.customer_id = ?
  `).get(id, req.user.customer_id);
  if (!row) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }
  db.prepare('INSERT INTO service_messages (service_request_id, sender_id, message) VALUES (?, ?, ?)').run(id, req.user.id, message);
  notifyAdmins('notif.newMessage', { code: row.tracking_number });
  if (row.tech_user_id) createNotification(row.tech_user_id, 'notif.newMessage', { code: row.tracking_number });
  return res.status(201).json({ messages: getRequestMessages(id) });
});

router.put('/requests/:id/review', (req, res) => {
  const id = Number(req.params.id);
  const rating = Number.parseInt(req.body.rating, 10);
  const reviewComment = cleanStr(req.body.review_comment, 500);
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  const row = db.prepare('SELECT id, service_status FROM service_requests WHERE id = ? AND customer_id = ?').get(id, req.user.customer_id);
  if (!row) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }
  if (!['completed', 'delivered'].includes(row.service_status)) {
    return res.status(400).json({ errorCode: 'INVALID_STATUS' });
  }
  db.prepare("UPDATE service_requests SET rating = ?, review_comment = ?, updated_at = datetime('now') WHERE id = ?")
    .run(rating, reviewComment, id);
  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  return res.json({ request: formatRequestRow(updated) });
});

router.get('/devices', (req, res) => {
  const devices = db.prepare(`
    SELECT d.*,
      (SELECT COUNT(*) FROM service_requests sr WHERE sr.device_id = d.id) AS request_count
    FROM devices d
    WHERE d.customer_id = ?
    ORDER BY d.created_at DESC
  `).all(req.user.customer_id);
  return res.json({ devices });
});

module.exports = router;
