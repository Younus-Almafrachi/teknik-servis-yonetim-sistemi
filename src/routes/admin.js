const express = require('express');
const bcrypt = require('bcryptjs');
const { db, runInTransaction } = require('../db');
const { requireRole } = require('../middleware/auth');
const {
  SERVICE_STATUSES,
  APPROVAL_STATUSES,
  PRIORITIES,
  DEVICE_TYPES,
  PAYMENT_STATUSES,
  PAYMENT_METHODS,
  isValidEmail,
  cleanStr,
  toNonNegativeNumber
} = require('../utils/constants');
const {
  REQUEST_SELECT_SQL,
  formatRequestRow,
  getRequestHistory,
  getRequestPayments,
  getRequestItems,
  getRequestMessages,
  sanitizeChecklist,
  addServiceItem,
  deleteServiceItem,
  getPriorRecordsBySerial,
  createNotification
} = require('../utils/queries');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/badges', (_req, res) => {
  const pendingRequests = db.prepare("SELECT COUNT(*) AS count FROM service_requests WHERE approval_status = 'pending'").get().count;
  const unassignedJobs = db.prepare("SELECT COUNT(*) AS count FROM service_requests WHERE technician_id IS NULL AND approval_status != 'rejected' AND service_status NOT IN ('completed', 'delivered')").get().count;
  const lowStockParts = db.prepare('SELECT COUNT(*) AS count FROM parts_inventory WHERE stock_qty <= min_stock').get().count;
  return res.json({ pendingRequests, unassignedJobs, lowStockParts });
});

router.get('/overview', (_req, res) => {
  const totalRequests = db.prepare('SELECT COUNT(*) AS count FROM service_requests').get().count;
  const pendingJobs = db.prepare(`
    SELECT COUNT(*) AS count FROM service_requests
    WHERE approval_status != 'rejected' AND service_status NOT IN ('completed', 'delivered')
  `).get().count;
  const repairedDevices = db.prepare(`
    SELECT COUNT(*) AS count FROM service_requests
    WHERE service_status IN ('completed', 'delivered')
  `).get().count;
  const activeTechnicians = db.prepare(`
    SELECT COUNT(*) AS count FROM technicians t
    JOIN users u ON u.id = t.user_id
    WHERE t.status = 'active' AND u.is_active = 1
  `).get().count;
  const totalRevenue = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total FROM payments
    WHERE payment_status IN ('paid', 'partial')
  `).get().total;

  const recentRows = db.prepare(`
    ${REQUEST_SELECT_SQL}
    ORDER BY sr.created_at DESC, sr.id DESC
    LIMIT 8
  `).all();

  return res.json({
    stats: {
      totalRequests,
      pendingJobs,
      repairedDevices,
      activeTechnicians,
      totalRevenue
    },
    recentRequests: recentRows.map(formatRequestRow)
  });
});

router.get('/requests', (req, res) => {
  const search = cleanStr(req.query.search, 100).toLowerCase();
  const approval = cleanStr(req.query.approval_status, 30);
  const status = cleanStr(req.query.service_status, 30);
  const unassignedOnly = req.query.unassigned === '1';

  const rows = db.prepare(`
    ${REQUEST_SELECT_SQL}
    ORDER BY sr.created_at DESC, sr.id DESC
  `).all();

  let requests = rows.map(formatRequestRow);

  if (approval && APPROVAL_STATUSES.includes(approval)) {
    requests = requests.filter((r) => r.approval_status === approval);
  }
  if (status && SERVICE_STATUSES.includes(status)) {
    requests = requests.filter((r) => r.service_status === status);
  }
  if (unassignedOnly) {
    requests = requests.filter((r) => !r.technician_id && r.approval_status !== 'rejected');
  }
  if (search) {
    requests = requests.filter((r) =>
      r.tracking_number.toLowerCase().includes(search) ||
      r.customer_name.toLowerCase().includes(search) ||
      r.brand.toLowerCase().includes(search) ||
      r.model.toLowerCase().includes(search) ||
      (r.technician_name || '').toLowerCase().includes(search)
    );
  }

  return res.json({ requests });
});

router.get('/requests/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const row = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  if (!row) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }

  const parts = db.prepare('SELECT id, sku, name, stock_qty, unit_price FROM parts_inventory WHERE stock_qty > 0 ORDER BY name ASC').all();
  return res.json({
    request: formatRequestRow(row),
    history: getRequestHistory(id),
    payments: getRequestPayments(id),
    items: getRequestItems(id),
    messages: getRequestMessages(id),
    priorRecords: getPriorRecordsBySerial(id, row.serial_number),
    parts
  });
});

router.put('/requests/:id/decision', (req, res) => {
  const id = Number(req.params.id);
  const approvalStatus = cleanStr(req.body.approval_status, 20);
  const rejectionReason = cleanStr(req.body.rejection_reason, 500);
  const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : 'normal';
  const estimatedFee = toNonNegativeNumber(req.body.estimated_fee, 0);
  const technicianId = req.body.technician_id ? Number(req.body.technician_id) : null;
  const adminNotes = cleanStr(req.body.admin_notes, 500);

  if (!Number.isInteger(id) || id <= 0 || !['accepted', 'rejected'].includes(approvalStatus)) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }

  const existing = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }

  if (technicianId) {
    const tech = db.prepare("SELECT id FROM technicians WHERE id = ? AND status = 'active'").get(technicianId);
    if (!tech) {
      return res.status(400).json({ errorCode: 'INVALID_TECHNICIAN' });
    }
  }

  runInTransaction(() => {
    const nextStatus = approvalStatus === 'accepted' && technicianId && existing.service_status === 'waiting'
      ? 'inspecting'
      : existing.service_status;

    db.prepare(`
      UPDATE service_requests
      SET approval_status = ?,
          rejection_reason = ?,
          technician_id = ?,
          estimated_fee = ?,
          priority = ?,
          admin_notes = ?,
          service_status = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      approvalStatus,
      approvalStatus === 'rejected' ? rejectionReason : '',
      approvalStatus === 'accepted' ? (technicianId || existing.technician_id) : null,
      estimatedFee,
      priority,
      adminNotes,
      nextStatus,
      id
    );

    const historyNote = approvalStatus === 'accepted'
      ? (adminNotes || 'Talep yönetici tarafından kabul edildi.')
      : (rejectionReason || 'Talep yönetici tarafından reddedildi.');

    db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, req.user.id, existing.service_status, nextStatus, historyNote);
  });

  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  const custUser = db.prepare('SELECT user_id FROM customers WHERE id = ?').get(updated.customer_id);
  if (custUser) {
    createNotification(custUser.user_id, 'notif.statusChanged', { code: updated.tracking_number, status: updated.service_status });
  }
  if (updated.technician_id) {
    const tUser = db.prepare('SELECT user_id FROM technicians WHERE id = ?').get(updated.technician_id);
    if (tUser) createNotification(tUser.user_id, 'notif.jobAssigned', { code: updated.tracking_number });
  }
  return res.json({
    request: formatRequestRow(updated),
    history: getRequestHistory(id)
  });
});

router.put('/requests/:id/assign', (req, res) => {
  const id = Number(req.params.id);
  const technicianId = Number(req.body.technician_id);
  const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : null;
  const hasFee = req.body.estimated_fee !== undefined && req.body.estimated_fee !== '';
  const estimatedFee = hasFee ? toNonNegativeNumber(req.body.estimated_fee, -1) : null;

  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(technicianId) || technicianId <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  if (hasFee && estimatedFee < 0) {
    return res.status(400).json({ errorCode: 'INVALID_AMOUNT' });
  }

  const existing = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }

  const tech = db.prepare(`
    SELECT t.id, u.full_name
    FROM technicians t
    JOIN users u ON u.id = t.user_id
    WHERE t.id = ? AND t.status = 'active' AND u.is_active = 1
  `).get(technicianId);

  if (!tech) {
    return res.status(400).json({ errorCode: 'INVALID_TECHNICIAN' });
  }

  runInTransaction(() => {
    const nextApproval = existing.approval_status === 'pending' ? 'accepted' : existing.approval_status;
    const nextStatus = existing.service_status === 'waiting' ? 'inspecting' : existing.service_status;
    const nextPriority = priority || existing.priority;
    const nextEst = hasFee ? estimatedFee : existing.estimated_fee;

    db.prepare(`
      UPDATE service_requests
      SET technician_id = ?,
          approval_status = ?,
          service_status = ?,
          priority = ?,
          estimated_fee = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(technicianId, nextApproval, nextStatus, nextPriority, nextEst, id);

    db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, req.user.id, existing.service_status, nextStatus, `Teknisyen atandı: ${tech.full_name}`);
  });

  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  const techUser = db.prepare('SELECT user_id FROM technicians WHERE id = ?').get(technicianId);
  if (techUser) createNotification(techUser.user_id, 'notif.jobAssigned', { code: updated.tracking_number });
  const custUser = db.prepare('SELECT user_id FROM customers WHERE id = ?').get(updated.customer_id);
  if (custUser) createNotification(custUser.user_id, 'notif.statusChanged', { code: updated.tracking_number, status: updated.service_status });
  return res.json({
    request: formatRequestRow(updated),
    history: getRequestHistory(id)
  });
});

router.put('/requests/:id/status', (req, res) => {
  const id = Number(req.params.id);
  const serviceStatus = cleanStr(req.body.service_status, 30);
  const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : null;
  const estimatedFee = req.body.estimated_fee !== undefined ? toNonNegativeNumber(req.body.estimated_fee, -1) : null;
  const finalFee = req.body.final_fee !== undefined ? toNonNegativeNumber(req.body.final_fee, -1) : null;
  const adminNotes = req.body.admin_notes !== undefined ? cleanStr(req.body.admin_notes, 500) : null;
  const note = cleanStr(req.body.note, 500);

  if (!Number.isInteger(id) || id <= 0 || !SERVICE_STATUSES.includes(serviceStatus)) {
    return res.status(400).json({ errorCode: 'INVALID_STATUS' });
  }
  if ((estimatedFee !== null && estimatedFee < 0) || (finalFee !== null && finalFee < 0)) {
    return res.status(400).json({ errorCode: 'INVALID_AMOUNT' });
  }

  const existing = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }

  const nextChecklist = req.body.checklist ? JSON.stringify(sanitizeChecklist(req.body.checklist)) : existing.checklist_json;
  const nextDelivery = req.body.estimated_delivery !== undefined ? cleanStr(req.body.estimated_delivery, 20) : existing.estimated_delivery;
  const nextWarranty = req.body.warranty_months !== undefined
    ? Math.max(0, Math.min(36, Number.parseInt(req.body.warranty_months, 10) || 0))
    : existing.warranty_months;

  runInTransaction(() => {
    db.prepare(`
      UPDATE service_requests
      SET service_status = ?,
          priority = ?,
          estimated_fee = ?,
          final_fee = ?,
          admin_notes = ?,
          checklist_json = ?,
          estimated_delivery = ?,
          warranty_months = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      serviceStatus,
      priority || existing.priority,
      estimatedFee !== null ? estimatedFee : existing.estimated_fee,
      finalFee !== null ? finalFee : existing.final_fee,
      adminNotes !== null ? adminNotes : existing.admin_notes,
      nextChecklist,
      nextDelivery,
      nextWarranty,
      id
    );

    db.prepare(`
      INSERT INTO service_history (service_request_id, changed_by, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, req.user.id, existing.service_status, serviceStatus, note || 'Yönetici tarafından güncellendi.');
  });

  const updated = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.id = ?`).get(id);
  const custUser = db.prepare('SELECT user_id FROM customers WHERE id = ?').get(updated.customer_id);
  if (custUser) {
    createNotification(
      custUser.user_id,
      serviceStatus === 'completed' ? 'notif.readyPickup' : 'notif.statusChanged',
      { code: updated.tracking_number, status: serviceStatus }
    );
  }
  return res.json({
    request: formatRequestRow(updated),
    history: getRequestHistory(id)
  });
});

router.post('/requests/:id/items', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM service_requests WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });

  const result = addServiceItem(id, req.user.id, req.body);
  if (result.errorCode) return res.status(400).json({ errorCode: result.errorCode });
  return res.status(201).json(result);
});

router.delete('/requests/:id/items/:itemId', (req, res) => {
  const id = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const existing = db.prepare('SELECT id FROM service_requests WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });

  const result = deleteServiceItem(id, itemId);
  if (result.errorCode) return res.status(404).json({ errorCode: result.errorCode });
  return res.json(result);
});

router.post('/requests/:id/messages', (req, res) => {
  const id = Number(req.params.id);
  const message = cleanStr(req.body.message, 600);
  if (!Number.isInteger(id) || id <= 0 || message.length < 2) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  const existing = db.prepare(`
    SELECT sr.id, sr.tracking_number, c.user_id AS customer_user_id, t.user_id AS tech_user_id
    FROM service_requests sr
    JOIN customers c ON c.id = sr.customer_id
    LEFT JOIN technicians t ON t.id = sr.technician_id
    WHERE sr.id = ?
  `).get(id);
  if (!existing) return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });

  db.prepare('INSERT INTO service_messages (service_request_id, sender_id, message) VALUES (?, ?, ?)').run(id, req.user.id, message);
  createNotification(existing.customer_user_id, 'notif.newMessage', { code: existing.tracking_number });
  if (existing.tech_user_id) createNotification(existing.tech_user_id, 'notif.newMessage', { code: existing.tracking_number });
  return res.status(201).json({ messages: getRequestMessages(id) });
});

router.get('/customers', (req, res) => {
  const search = cleanStr(req.query.search, 100).toLowerCase();
  const rows = db.prepare(`
    SELECT
      c.id,
      c.user_id,
      c.address,
      c.company_name,
      c.created_at,
      u.full_name,
      u.email,
      u.phone,
      u.is_active,
      (SELECT COUNT(*) FROM devices d WHERE d.customer_id = c.id) AS device_count,
      (SELECT COUNT(*) FROM service_requests sr WHERE sr.customer_id = c.id) AS request_count,
      COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.customer_id = c.id AND p.payment_status IN ('paid', 'partial')), 0) AS total_paid
    FROM customers c
    JOIN users u ON u.id = c.user_id
    ORDER BY c.created_at DESC
  `).all();

  const customers = search
    ? rows.filter((c) =>
        c.full_name.toLowerCase().includes(search) ||
        c.email.toLowerCase().includes(search) ||
        (c.phone || '').toLowerCase().includes(search) ||
        (c.company_name || '').toLowerCase().includes(search)
      )
    : rows;

  return res.json({ customers });
});

router.get('/customers/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const customer = db.prepare(`
    SELECT c.id, c.user_id, c.address, c.company_name, c.created_at,
           u.full_name, u.email, u.phone, u.is_active
    FROM customers c
    JOIN users u ON u.id = c.user_id
    WHERE c.id = ?
  `).get(id);

  if (!customer) {
    return res.status(404).json({ errorCode: 'CUSTOMER_NOT_FOUND' });
  }

  const devices = db.prepare('SELECT * FROM devices WHERE customer_id = ? ORDER BY created_at DESC').all(id);
  const requests = db.prepare(`${REQUEST_SELECT_SQL} WHERE sr.customer_id = ? ORDER BY sr.created_at DESC`).all(id).map(formatRequestRow);

  return res.json({ customer, devices, requests });
});

router.put('/customers/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'CUSTOMER_NOT_FOUND' });
  }

  const fullName = cleanStr(req.body.full_name, 120);
  const phone = cleanStr(req.body.phone, 40);
  const address = cleanStr(req.body.address, 250);
  const companyName = cleanStr(req.body.company_name, 120);
  const isActive = req.body.is_active === false || req.body.is_active === 0 ? 0 : 1;

  if (fullName.length < 2) {
    return res.status(400).json({ errorCode: 'INVALID_FULL_NAME' });
  }

  runInTransaction(() => {
    db.prepare('UPDATE users SET full_name = ?, phone = ?, is_active = ? WHERE id = ?')
      .run(fullName, phone, isActive, existing.user_id);
    db.prepare('UPDATE customers SET address = ?, company_name = ? WHERE id = ?')
      .run(address, companyName, id);
  });

  return res.json({ ok: true });
});

router.get('/technicians', (_req, res) => {
  const technicians = db.prepare(`
    SELECT
      t.id,
      t.user_id,
      t.specialty,
      t.experience_years,
      t.status,
      t.notes,
      t.created_at,
      u.full_name,
      u.email,
      u.phone,
      u.is_active,
      (SELECT COUNT(*) FROM service_requests sr WHERE sr.technician_id = t.id AND sr.service_status NOT IN ('completed', 'delivered')) AS active_jobs,
      (SELECT COUNT(*) FROM service_requests sr WHERE sr.technician_id = t.id AND sr.service_status IN ('completed', 'delivered')) AS completed_jobs
    FROM technicians t
    JOIN users u ON u.id = t.user_id
    ORDER BY t.status ASC, u.full_name ASC
  `).all();

  return res.json({ technicians });
});

router.post('/technicians', (req, res) => {
  const fullName = cleanStr(req.body.full_name, 120);
  const email = cleanStr(req.body.email, 160).toLowerCase();
  const phone = cleanStr(req.body.phone, 40);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const specialty = cleanStr(req.body.specialty, 120);
  const experienceYears = Math.max(0, Math.min(60, Number.parseInt(req.body.experience_years || '1', 10) || 0));
  const notes = cleanStr(req.body.notes, 300);

  if (fullName.length < 2) return res.status(400).json({ errorCode: 'INVALID_FULL_NAME' });
  if (!isValidEmail(email)) return res.status(400).json({ errorCode: 'INVALID_EMAIL' });
  if (password.length < 6) return res.status(400).json({ errorCode: 'PASSWORD_TOO_SHORT' });
  if (specialty.length < 2) return res.status(400).json({ errorCode: 'INVALID_SPECIALTY' });

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) {
    return res.status(409).json({ errorCode: 'EMAIL_EXISTS' });
  }

  const hash = bcrypt.hashSync(password, 10);

  const techId = runInTransaction(() => {
    const uRes = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role, phone, is_active, preferred_lang)
      VALUES (?, ?, ?, 'technician', ?, 1, 'tr')
    `).run(fullName, email, hash, phone);
    const userId = Number(uRes.lastInsertRowid);
    const tRes = db.prepare(`
      INSERT INTO technicians (user_id, specialty, experience_years, status, notes)
      VALUES (?, ?, ?, 'active', ?)
    `).run(userId, specialty, experienceYears, notes);
    return Number(tRes.lastInsertRowid);
  });

  return res.status(201).json({ id: techId });
});

router.put('/technicians/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const existing = db.prepare('SELECT * FROM technicians WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'TECHNICIAN_NOT_FOUND' });
  }

  const fullName = cleanStr(req.body.full_name, 120);
  const email = cleanStr(req.body.email, 160).toLowerCase();
  const phone = cleanStr(req.body.phone, 40);
  const specialty = cleanStr(req.body.specialty, 120);
  const experienceYears = Math.max(0, Math.min(60, Number.parseInt(req.body.experience_years ?? existing.experience_years, 10) || 0));
  const status = req.body.status === 'inactive' ? 'inactive' : 'active';
  const notes = cleanStr(req.body.notes, 300);
  const newPassword = typeof req.body.password === 'string' ? req.body.password : '';

  if (fullName.length < 2) return res.status(400).json({ errorCode: 'INVALID_FULL_NAME' });
  if (!isValidEmail(email)) return res.status(400).json({ errorCode: 'INVALID_EMAIL' });
  if (specialty.length < 2) return res.status(400).json({ errorCode: 'INVALID_SPECIALTY' });
  if (newPassword && newPassword.length < 6) return res.status(400).json({ errorCode: 'PASSWORD_TOO_SHORT' });

  const emailOwner = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, existing.user_id);
  if (emailOwner) {
    return res.status(409).json({ errorCode: 'EMAIL_EXISTS' });
  }

  runInTransaction(() => {
    const isActive = status === 'active' ? 1 : 0;
    db.prepare('UPDATE users SET full_name = ?, email = ?, phone = ?, is_active = ? WHERE id = ?')
      .run(fullName, email, phone, isActive, existing.user_id);
    if (newPassword) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
        .run(bcrypt.hashSync(newPassword, 10), existing.user_id);
    }
    db.prepare('UPDATE technicians SET specialty = ?, experience_years = ?, status = ?, notes = ? WHERE id = ?')
      .run(specialty, experienceYears, status, notes, id);
  });

  return res.json({ ok: true });
});

router.delete('/technicians/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const existing = db.prepare('SELECT * FROM technicians WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'TECHNICIAN_NOT_FOUND' });
  }

  runInTransaction(() => {
    db.prepare(`
      UPDATE service_requests
      SET technician_id = NULL
      WHERE technician_id = ? AND service_status NOT IN ('completed', 'delivered')
    `).run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(existing.user_id);
  });

  return res.json({ ok: true });
});

router.get('/technicians/:id/completed-jobs', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ errorCode: 'INVALID_ID' });
  }

  const tech = db.prepare(`
    SELECT t.id, u.full_name, t.specialty
    FROM technicians t JOIN users u ON u.id = t.user_id
    WHERE t.id = ?
  `).get(id);

  if (!tech) {
    return res.status(404).json({ errorCode: 'TECHNICIAN_NOT_FOUND' });
  }

  const jobs = db.prepare(`
    ${REQUEST_SELECT_SQL}
    WHERE sr.technician_id = ? AND sr.service_status IN ('completed', 'delivered')
    ORDER BY sr.updated_at DESC
  `).all(id).map(formatRequestRow);

  return res.json({ technician: tech, jobs });
});

router.get('/devices', (req, res) => {
  const search = cleanStr(req.query.search, 100).toLowerCase();
  const deviceType = cleanStr(req.query.device_type, 40);

  const rows = db.prepare(`
    SELECT
      d.*,
      u.full_name AS customer_name,
      u.phone AS customer_phone,
      (SELECT COUNT(*) FROM service_requests sr WHERE sr.device_id = d.id) AS request_count,
      (SELECT sr.service_status FROM service_requests sr WHERE sr.device_id = d.id ORDER BY sr.id DESC LIMIT 1) AS latest_status,
      (SELECT sr.tracking_number FROM service_requests sr WHERE sr.device_id = d.id ORDER BY sr.id DESC LIMIT 1) AS latest_tracking
    FROM devices d
    JOIN customers c ON c.id = d.customer_id
    JOIN users u ON u.id = c.user_id
    ORDER BY d.created_at DESC, d.id DESC
  `).all();

  let devices = rows;
  if (deviceType && DEVICE_TYPES.includes(deviceType)) {
    devices = devices.filter((d) => d.device_type === deviceType);
  }
  if (search) {
    devices = devices.filter((d) =>
      d.brand.toLowerCase().includes(search) ||
      d.model.toLowerCase().includes(search) ||
      (d.serial_number || '').toLowerCase().includes(search) ||
      d.customer_name.toLowerCase().includes(search)
    );
  }

  return res.json({ devices });
});

router.put('/devices/:id', (req, res) => {
  const id = Number(req.params.id);
  const deviceType = cleanStr(req.body.device_type, 40);
  const brand = cleanStr(req.body.brand, 80);
  const model = cleanStr(req.body.model, 100);
  const serialNumber = cleanStr(req.body.serial_number, 80);

  if (!Number.isInteger(id) || id <= 0 || !DEVICE_TYPES.includes(deviceType) || !brand || !model) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }

  const existing = db.prepare('SELECT id FROM devices WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ errorCode: 'DEVICE_NOT_FOUND' });
  }

  db.prepare(`
    UPDATE devices
    SET device_type = ?, brand = ?, model = ?, serial_number = ?
    WHERE id = ?
  `).run(deviceType, brand, model, serialNumber, id);

  return res.json({ ok: true });
});

router.get('/payments', (_req, res) => {
  const requests = db.prepare(`
    ${REQUEST_SELECT_SQL}
    ORDER BY sr.created_at DESC, sr.id DESC
  `).all().map(formatRequestRow);

  const history = db.prepare(`
    SELECT
      p.*,
      sr.tracking_number,
      sr.estimated_fee,
      sr.final_fee,
      cu.full_name AS customer_name,
      ru.full_name AS recorded_by_name
    FROM payments p
    JOIN service_requests sr ON sr.id = p.service_request_id
    JOIN customers c ON c.id = p.customer_id
    JOIN users cu ON cu.id = c.user_id
    LEFT JOIN users ru ON ru.id = p.recorded_by
    ORDER BY p.created_at DESC, p.id DESC
  `).all();

  const totalCollected = history
    .filter((p) => p.payment_status === 'paid' || p.payment_status === 'partial')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const totalExpected = requests
    .filter((r) => r.approval_status !== 'rejected')
    .reduce((sum, r) => sum + Number(r.final_fee || r.estimated_fee || 0), 0);

  return res.json({
    requests,
    history,
    summary: {
      totalCollected,
      totalExpected,
      outstanding: Math.max(0, totalExpected - totalCollected)
    }
  });
});

router.post('/payments', (req, res) => {
  const serviceRequestId = Number(req.body.service_request_id);
  const amount = toNonNegativeNumber(req.body.amount, -1);
  const finalFee = req.body.final_fee !== undefined && req.body.final_fee !== ''
    ? toNonNegativeNumber(req.body.final_fee, -1)
    : null;
  const paymentStatus = cleanStr(req.body.payment_status, 20);
  const paymentMethod = cleanStr(req.body.payment_method, 20);
  const notes = cleanStr(req.body.notes, 300);
  const cardLast4 = cleanStr(req.body.card_last4, 4).replace(/\D/g, '').slice(-4);
  const cardBrand = cleanStr(req.body.card_brand, 30);

  if (
    !Number.isInteger(serviceRequestId) || serviceRequestId <= 0 ||
    amount < 0 ||
    (finalFee !== null && finalFee < 0) ||
    !PAYMENT_STATUSES.includes(paymentStatus) ||
    !PAYMENT_METHODS.includes(paymentMethod)
  ) {
    return res.status(400).json({ errorCode: 'INVALID_PAYMENT_FIELDS' });
  }

  const sr = db.prepare('SELECT id, customer_id, final_fee FROM service_requests WHERE id = ?').get(serviceRequestId);
  if (!sr) {
    return res.status(404).json({ errorCode: 'REQUEST_NOT_FOUND' });
  }

  runInTransaction(() => {
    if (finalFee !== null) {
      db.prepare("UPDATE service_requests SET final_fee = ?, updated_at = datetime('now') WHERE id = ?")
        .run(finalFee, serviceRequestId);
    }

    const paidAt = paymentStatus === 'paid' || paymentStatus === 'partial'
      ? new Date().toISOString().slice(0, 19).replace('T', ' ')
      : null;

    db.prepare(`
      INSERT INTO payments (service_request_id, customer_id, amount, payment_status, payment_method, card_last4, card_brand, paid_at, notes, recorded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(serviceRequestId, sr.customer_id, amount, paymentStatus, paymentMethod, cardLast4, cardBrand, paidAt, notes, req.user.id);
  });

  return res.status(201).json({ ok: true });
});

router.get('/reports', (_req, res) => {
  const statusBreakdown = db.prepare(`
    SELECT service_status, COUNT(*) AS count
    FROM service_requests
    GROUP BY service_status
  `).all();

  const deviceBreakdown = db.prepare(`
    SELECT d.device_type, COUNT(*) AS count
    FROM service_requests sr
    JOIN devices d ON d.id = sr.device_id
    GROUP BY d.device_type
    ORDER BY count DESC
  `).all();

  const technicianPerformance = db.prepare(`
    SELECT
      t.id,
      u.full_name,
      t.specialty,
      t.status,
      COUNT(sr.id) AS total_assigned,
      SUM(CASE WHEN sr.service_status IN ('completed', 'delivered') THEN 1 ELSE 0 END) AS completed_count,
      COALESCE(SUM(CASE WHEN sr.service_status IN ('completed', 'delivered') THEN COALESCE(NULLIF(sr.final_fee, 0), sr.estimated_fee) ELSE 0 END), 0) AS generated_value,
      ROUND(AVG(CASE WHEN sr.rating > 0 THEN sr.rating END), 1) AS avg_rating,
      SUM(CASE WHEN sr.rating > 0 THEN 1 ELSE 0 END) AS review_count
    FROM technicians t
    JOIN users u ON u.id = t.user_id
    LEFT JOIN service_requests sr ON sr.technician_id = t.id
    GROUP BY t.id
    ORDER BY completed_count DESC, total_assigned DESC
  `).all();

  const monthlyRevenue = db.prepare(`
    SELECT
      substr(COALESCE(paid_at, created_at), 1, 7) AS month,
      SUM(amount) AS revenue,
      COUNT(*) AS payment_count
    FROM payments
    WHERE payment_status IN ('paid', 'partial') AND amount > 0
    GROUP BY month
    ORDER BY month DESC
    LIMIT 6
  `).all();

  const exportRows = db.prepare(`${REQUEST_SELECT_SQL} ORDER BY sr.created_at DESC`).all().map(formatRequestRow);

  return res.json({
    statusBreakdown,
    deviceBreakdown,
    technicianPerformance,
    monthlyRevenue,
    exportRows
  });
});

router.get('/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  for (const r of rows) settings[r.key] = r.value;
  return res.json({ settings });
});

router.put('/settings', (req, res) => {
  const allowed = [
    'company_name',
    'support_email',
    'support_phone',
    'address',
    'currency',
    'diagnostic_fee',
    'working_hours'
  ];

  const upsert = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  runInTransaction(() => {
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        let val = cleanStr(String(req.body[key]), 200);
        if (key === 'diagnostic_fee') {
          val = String(toNonNegativeNumber(val, 0));
        }
        if (key === 'currency' && !['TRY', 'EUR', 'USD'].includes(val)) {
          val = 'TRY';
        }
        upsert.run(key, val);
      }
    }
  });

  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  for (const r of rows) settings[r.key] = r.value;
  return res.json({ settings });
});

router.get('/inventory', (_req, res) => {
  const parts = db.prepare('SELECT * FROM parts_inventory ORDER BY (stock_qty <= min_stock) DESC, name ASC').all();
  return res.json({ parts });
});

router.post('/inventory', (req, res) => {
  const sku = cleanStr(req.body.sku, 40).toUpperCase();
  const name = cleanStr(req.body.name, 140);
  const stockQty = Math.max(0, Number.parseInt(req.body.stock_qty || '0', 10) || 0);
  const minStock = Math.max(0, Number.parseInt(req.body.min_stock || '3', 10) || 0);
  const unitPrice = toNonNegativeNumber(req.body.unit_price, -1);

  if (sku.length < 2 || name.length < 2 || unitPrice < 0) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  const dup = db.prepare('SELECT id FROM parts_inventory WHERE sku = ?').get(sku);
  if (dup) return res.status(409).json({ errorCode: 'SKU_EXISTS' });

  const r = db.prepare('INSERT INTO parts_inventory (sku, name, stock_qty, min_stock, unit_price) VALUES (?, ?, ?, ?, ?)')
    .run(sku, name, stockQty, minStock, unitPrice);
  return res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/inventory/:id', (req, res) => {
  const id = Number(req.params.id);
  const sku = cleanStr(req.body.sku, 40).toUpperCase();
  const name = cleanStr(req.body.name, 140);
  const stockQty = Math.max(0, Number.parseInt(req.body.stock_qty ?? '0', 10) || 0);
  const minStock = Math.max(0, Number.parseInt(req.body.min_stock ?? '3', 10) || 0);
  const unitPrice = toNonNegativeNumber(req.body.unit_price, -1);

  if (!Number.isInteger(id) || id <= 0 || sku.length < 2 || name.length < 2 || unitPrice < 0) {
    return res.status(400).json({ errorCode: 'INVALID_REQUEST_FIELDS' });
  }
  const existing = db.prepare('SELECT id FROM parts_inventory WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ errorCode: 'NOT_FOUND' });

  db.prepare("UPDATE parts_inventory SET sku = ?, name = ?, stock_qty = ?, min_stock = ?, unit_price = ?, updated_at = datetime('now') WHERE id = ?")
    .run(sku, name, stockQty, minStock, unitPrice, id);
  return res.json({ ok: true });
});

router.delete('/inventory/:id', (req, res) => {
  const id = Number(req.params.id);
  const r = db.prepare('DELETE FROM parts_inventory WHERE id = ?').run(id);
  if (!r.changes) return res.status(404).json({ errorCode: 'NOT_FOUND' });
  return res.json({ ok: true });
});

module.exports = router;
