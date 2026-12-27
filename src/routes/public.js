const express = require('express');
const QRCode = require('qrcode');
const { db } = require('../db');
const { cleanStr } = require('../utils/constants');
const { getRequestItems } = require('../utils/queries');

const router = express.Router();

router.get('/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  for (const r of rows) {
    settings[r.key] = r.value;
  }
  return res.json({ settings });
});

router.get('/track/:trackingNumber', (req, res) => {
  const code = cleanStr(req.params.trackingNumber, 40).toUpperCase();
  if (!code) {
    return res.status(400).json({ errorCode: 'TRACKING_REQUIRED' });
  }

  const row = db.prepare(`
    SELECT
      sr.id,
      sr.tracking_number,
      sr.approval_status,
      sr.rejection_reason,
      sr.service_status,
      sr.estimated_fee,
      sr.final_fee,
      sr.warranty_months,
      sr.estimated_delivery,
      sr.checklist_json,
      sr.priority,
      sr.created_at,
      sr.updated_at,
      d.device_type,
      d.brand,
      d.model,
      tu.full_name AS technician_name,
      COALESCE((
        SELECT p.payment_status FROM payments p
        WHERE p.service_request_id = sr.id
        ORDER BY p.id DESC LIMIT 1
      ), 'unpaid') AS payment_status,
      COALESCE((
        SELECT SUM(p.amount) FROM payments p
        WHERE p.service_request_id = sr.id AND p.payment_status IN ('paid', 'partial')
      ), 0) AS paid_amount
    FROM service_requests sr
    JOIN devices d ON d.id = sr.device_id
    LEFT JOIN technicians t ON t.id = sr.technician_id
    LEFT JOIN users tu ON tu.id = t.user_id
    WHERE UPPER(sr.tracking_number) = ?
  `).get(code);

  if (!row) {
    return res.status(404).json({ errorCode: 'TRACKING_NOT_FOUND' });
  }

  const history = db.prepare(`
    SELECT previous_status, new_status, note, created_at
    FROM service_history
    WHERE service_request_id = ?
    ORDER BY created_at ASC, id ASC
  `).all(row.id);

  const effectiveFee = Number(row.final_fee) > 0 ? Number(row.final_fee) : Number(row.estimated_fee || 0);
  const paidAmount = Number(row.paid_amount || 0);
  row.effective_fee = effectiveFee;
  row.paid_amount = paidAmount;
  row.remaining_amount = Math.max(0, Math.round((effectiveFee - paidAmount) * 100) / 100);
  try {
    row.checklist = JSON.parse(row.checklist_json || '{}');
  } catch {
    row.checklist = {};
  }
  const items = getRequestItems(row.id);

  return res.json({ tracking: row, history, items });
});

router.get('/qr/:trackingNumber', async (req, res) => {
  const code = cleanStr(req.params.trackingNumber, 40).toUpperCase();
  if (!code || !/^[A-Z0-9-]+$/.test(code)) {
    return res.status(400).send('Invalid tracking code');
  }
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  const targetUrl = `${protocol}://${host}/track?code=${encodeURIComponent(code)}`;
  try {
    const svg = await QRCode.toString(targetUrl, { type: 'svg', margin: 1, width: 150 });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(svg);
  } catch {
    return res.status(500).send('QR generation failed');
  }
});

module.exports = router;
