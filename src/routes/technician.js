const path = require('path');
const express = require('express');
const { db, runInTransaction } = require('../db');
const { requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { SERVICE_STATUSES, cleanStr, toNonNegativeNumber, parsePhotosJson } = require('../utils/constants');
const {
  REQUEST_SELECT_SQL,
  formatRequestRow,
  getRequestHistory,
  getRequestItems,
  getRequestMessages,
  sanitizeChecklist,
  addServiceItem,
  deleteServiceItem,
  getPriorRecordsBySerial,
  createNotification
} = require('../utils/queries');

const router = express.Router();
router.use(requireRole('technician'));

router.get('/jobs', (req, res) => {
  const status = cleanStr(req.query.status, 40);
  const rows = db.prepare(`
    ${REQUEST_SELECT_SQL}
    WHERE sr.technician_id = ?
    ORDER BY
      CASE sr.priority
        WHEN 'urgent' THEN 1
        WHEN 'high' THEN 2
        WHEN 'normal' THEN 3
        ELSE 4
      END,
      sr.updated_at DESC
  `).all(req.user.technician_id);

  let jobs = rows.map(formatRequestRow);
  const stats = {
    total: jobs.length,
    active: jobs.filter((j) => !['completed', 'delivered'].includes(j.service_status)).length,
    waitingParts: jobs.filter((j) => j.service_status === 'waiting_parts').length,
    completed: jobs.filter((j) => ['completed', 'delivered'].includes(j.service_status)).length
  };

  if (status && SERVICE_STATUSES.includes(status)) {
    jobs = jobs.filter((j) => j.service_status === status);
  }

  return res.json({ jobs, stats });
});

router.get('/jobs/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const row = db.prepare(`
    ${REQUEST_SELECT_SQL}
    WHERE sr.id = ? AND sr.technician_id = ?
  `).get(id, req.user.technician_id);

  if (!row) {
    return res.status(404).json({ errorCode: 'JOB_NOT_FOUND' });
  }

  const parts = db.prepare('SELECT id, sku, name, stock_qty, unit_price FROM parts_inventory WHERE stock_qty > 0 ORDER BY name ASC').all();
  return res.json({
    job: formatRequestRow(row),
    history: getRequestHistory(id),
    items: getRequestItems(id),
    messages: getRequestMessages(id),
    priorRecords: getPriorRecordsBySerial(id, row.serial_number),
    parts
  });
});

router.put('/jobs/:id/status', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const newStatus = cleanStr(req.body.service_status, 40);
  const note = cleanStr(req.body.note, 500);
  const hasEstimatedFee = req.body.estimated_fee !== undefined && req.body.estimated_fee !== '';
  const estimatedFee = hasEstimatedFee ? toNonNegativeNumber(req.body.estimated_fee, -1) : null;

  if (!SERVICE_STATUSES.includes(newStatus)) {
    return res.status(400).json({ errorCode: 'INVALID_STATUS' });
  }
  if (hasEstimatedFee && estimatedFee < 0) {
    return res.status(400).json({ errorCode: 'INVALID_AMOUNT' });
  }

  const existing = db.prepare(`
    SELECT id, service_status, estimated_fee, checklist_json, estimated_delivery, warranty_months
    FROM service_requests
    WHERE id = ? AND technician_id = ?
  `).get(id, req.user.technician_id);

  if (!existing) {
    return res.status(404).json({ errorCode: 'JOB_NOT_FOUND' });
  }

  const nextChecklist = req.body.checklist ? JSON.stringify(sanitizeChecklist(req.body.checklist)) : existing.checklist_json;
  const nextDelivery = req.body.estimated_delivery !== undefined ? cleanStr(req.body.estimated_delivery, 20) : existing.estimated_delivery;
  const nextWarranty = req.body.warranty_months !== undefined
    ? Math.max(0, Math.min(36, Number.parseInt(req.body.warranty_months, 10) || 0))
    : existing.warranty_months;

  runInTransaction(() => {
    const nextEst = hasEstimatedFee ? estimatedFee : existing.estimated_fee;
    db.prepare(`
      UPDATE service_requests
      SET service_status = ?, estimated_fee = ?, checklist_json = ?, estimated_delivery = ?, warranty_months = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(newStatus, nextEst, nextChecklist, nextDelivery, nextWarranty, id);

    db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, req.user.id, existing.service_status, newStatus, note);
  });

  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  const custUser = db.prepare('SELECT user_id FROM customers WHERE id = ?').get(updated.customer_id);
  if (custUser) {
    createNotification(
      custUser.user_id,
      newStatus === 'completed' ? 'notif.readyPickup' : 'notif.statusChanged',
      { code: updated.tracking_number, status: newStatus }
    );
  }
  return res.json({
    job: formatRequestRow(updated),
    history: getRequestHistory(id)
  });
});

router.post('/jobs/:id/repair-photos', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  upload.array('photos', 5)(req, res, (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ errorCode: uploadErr.code || 'UPLOAD_FAILED' });
    }
    const row = db.prepare('SELECT id, repair_photos_json FROM service_requests WHERE id = ? AND technician_id = ?')
      .get(id, req.user.technician_id);
    if (!row) {
      return res.status(404).json({ errorCode: 'JOB_NOT_FOUND' });
    }
    const existing = parsePhotosJson(row.repair_photos_json);
    const added = (req.files || []).map((f) => path.basename(f.filename));
    const merged = existing.concat(added).slice(0, 10);
    db.prepare("UPDATE service_requests SET repair_photos_json = ?, updated_at = datetime('now') WHERE id = ?")
      .run(JSON.stringify(merged), id);
    return res.status(201).json({ repair_photos: merged });
  });
});

router.post('/jobs/:id/items', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id FROM service_requests WHERE id = ? AND technician_id = ?').get(id, req.user.technician_id);
  if (!row) return res.status(404).json({ errorCode: 'JOB_NOT_FOUND' });

  const result = addServiceItem(id, req.user.id, req.body);
  if (result.errorCode) return res.status(400).json({ errorCode: result.errorCode });
  return res.status(201).json(result);
});

router.delete('/jobs/:id/items/:itemId', (req, res) => {
  const id = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const row = db.prepare('SELECT id FROM service_requests WHERE id = ? AND technician_id = ?').get(id, req.user.technician_id);
  if (!row) return res.status(404).json({ errorCode: 'JOB_NOT_FOUND' });

  const result = deleteServiceItem(id, itemId);
  if (result.errorCode) return res.status(404).json({ errorCode: result.errorCode });
  return res.json(result);
});

router.post('/jobs/:id/messages', (req, res) => {
  const id = Number(req.params.id);
  const message = cleanStr(req.body.message, 600);
  if (!Number.isInteger(id) || id <= 0 || message.length < 2) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  const row = db.prepare(`
    SELECT sr.id, sr.tracking_number, c.user_id AS customer_user_id
    FROM service_requests sr
    JOIN customers c ON c.id = sr.customer_id
    WHERE sr.id = ? AND sr.technician_id = ?
  `).get(id, req.user.technician_id);
  if (!row) return res.status(404).json({ errorCode: 'JOB_NOT_FOUND' });

  db.prepare('INSERT INTO service_messages (service_request_id, sender_id, message) VALUES (?, ?, ?)').run(id, req.user.id, message);
  createNotification(row.customer_user_id, 'notif.newMessage', { code: row.tracking_number });
  return res.status(201).json({ messages: getRequestMessages(id) });
});

module.exports = router;
