const { db, runInTransaction } = require('../db');
const { parsePhotosJson, cleanStr, toNonNegativeNumber } = require('./constants');

const REQUEST_SELECT_SQL = `
  SELECT
    sr.id,
    sr.tracking_number,
    sr.customer_id,
    sr.device_id,
    sr.technician_id,
    sr.issue_description,
    sr.photos_json,
    sr.repair_photos_json,
    sr.checklist_json,
    sr.approval_status,
    sr.rejection_reason,
    sr.service_status,
    sr.estimated_fee,
    sr.final_fee,
    sr.quote_approval,
    sr.warranty_months,
    sr.estimated_delivery,
    sr.delivery_method,
    sr.cargo_company,
    sr.cargo_tracking_no,
    sr.rating,
    sr.review_comment,
    sr.priority,
    sr.admin_notes,
    sr.created_at,
    sr.updated_at,
    d.device_type,
    d.brand,
    d.model,
    d.serial_number,
    cu.full_name AS customer_name,
    cu.email AS customer_email,
    cu.phone AS customer_phone,
    c.address AS customer_address,
    c.company_name AS customer_company,
    tu.full_name AS technician_name,
    tu.phone AS technician_phone,
    t.specialty AS technician_specialty,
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
  JOIN customers c ON c.id = sr.customer_id
  JOIN users cu ON cu.id = c.user_id
  LEFT JOIN technicians t ON t.id = sr.technician_id
  LEFT JOIN users tu ON tu.id = t.user_id
`;

function parseChecklistJson(raw) {
  try {
    const obj = JSON.parse(raw || '{}');
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

function formatRequestRow(row) {
  if (!row) return null;
  const effectiveFee = Number(row.final_fee) > 0 ? Number(row.final_fee) : Number(row.estimated_fee || 0);
  const paidAmount = Number(row.paid_amount || 0);
  const remainingAmount = Math.max(0, Math.round((effectiveFee - paidAmount) * 100) / 100);
  return {
    ...row,
    effective_fee: effectiveFee,
    paid_amount: paidAmount,
    remaining_amount: remainingAmount,
    photos: parsePhotosJson(row.photos_json),
    repair_photos: parsePhotosJson(row.repair_photos_json),
    checklist: parseChecklistJson(row.checklist_json)
  };
}

function getRequestHistory(requestId) {
  return db.prepare(`
    SELECT
      sh.id,
      sh.service_request_id,
      sh.previous_status,
      sh.new_status,
      sh.note,
      sh.created_at,
      u.full_name AS changed_by_name,
      u.role AS changed_by_role
    FROM service_history sh
    LEFT JOIN users u ON u.id = sh.changed_by
    WHERE sh.service_request_id = ?
    ORDER BY sh.created_at ASC, sh.id ASC
  `).all(requestId);
}

function getRequestPayments(requestId) {
  return db.prepare(`
    SELECT
      p.*,
      u.full_name AS recorded_by_name
    FROM payments p
    LEFT JOIN users u ON u.id = p.recorded_by
    WHERE p.service_request_id = ?
    ORDER BY p.created_at DESC, p.id DESC
  `).all(requestId);
}

function getRequestItems(requestId) {
  return db.prepare(`
    SELECT si.*, u.full_name AS created_by_name
    FROM service_items si
    LEFT JOIN users u ON u.id = si.created_by
    WHERE si.service_request_id = ?
    ORDER BY si.id ASC
  `).all(requestId);
}

function getRequestMessages(requestId) {
  return db.prepare(`
    SELECT sm.id, sm.service_request_id, sm.message, sm.created_at,
           u.full_name AS sender_name, u.role AS sender_role
    FROM service_messages sm
    JOIN users u ON u.id = sm.sender_id
    WHERE sm.service_request_id = ?
    ORDER BY sm.created_at ASC, sm.id ASC
  `).all(requestId);
}

const CHECKLIST_KEYS = [
  'screen_display',
  'battery_power',
  'ports_connectivity',
  'thermal_stress',
  'cleaning_assembly'
];

function sanitizeChecklist(input) {
  const out = {};
  for (const k of CHECKLIST_KEYS) {
    out[k] = Boolean(input && input[k]);
  }
  return out;
}

function addServiceItem(requestId, userId, body) {
  const itemType = body.item_type === 'part' ? 'part' : (body.item_type === 'labor' ? 'labor' : '');
  const partId = body.part_id ? Number(body.part_id) : null;
  let description = cleanStr(body.description, 160);
  const quantity = Math.max(1, Math.min(100, Number.parseInt(body.quantity || '1', 10) || 1));
  let unitPrice = toNonNegativeNumber(body.unit_price, -1);

  if (!itemType) return { errorCode: 'INVALID_REQUEST_FIELDS' };

  try {
    return runInTransaction(() => {
      let linkedPartId = null;
      if (partId && itemType === 'part') {
        const part = db.prepare('SELECT * FROM parts_inventory WHERE id = ?').get(partId);
        if (!part) return { errorCode: 'NOT_FOUND' };
        if (part.stock_qty < quantity) return { errorCode: 'INSUFFICIENT_STOCK' };
        linkedPartId = part.id;
        if (!description) description = part.name;
        if (unitPrice < 0) unitPrice = Number(part.unit_price);
        db.prepare("UPDATE parts_inventory SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ?")
          .run(quantity, part.id);
      }

      if (description.length < 2 || unitPrice < 0) {
        return { errorCode: 'INVALID_REQUEST_FIELDS' };
      }

      db.prepare(`
        INSERT INTO service_items (service_request_id, part_id, item_type, description, quantity, unit_price, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(requestId, linkedPartId, itemType, description, quantity, unitPrice, userId);

      const items = getRequestItems(requestId);
      const total = items.reduce((s, it) => s + Number(it.quantity) * Number(it.unit_price), 0);
      db.prepare("UPDATE service_requests SET estimated_fee = ?, updated_at = datetime('now') WHERE id = ?")
        .run(Math.round(total * 100) / 100, requestId);

      return { items, total };
    });
  } catch (err) {
    return { errorCode: err.code || 'SERVER_ERROR' };
  }
}

function deleteServiceItem(requestId, itemId) {
  return runInTransaction(() => {
    const existing = db.prepare('SELECT * FROM service_items WHERE id = ? AND service_request_id = ?').get(itemId, requestId);
    if (!existing) return { errorCode: 'NOT_FOUND' };
    if (existing.part_id) {
      db.prepare("UPDATE parts_inventory SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?")
        .run(existing.quantity, existing.part_id);
    }
    db.prepare('DELETE FROM service_items WHERE id = ?').run(itemId);
    const items = getRequestItems(requestId);
    const total = items.reduce((s, it) => s + Number(it.quantity) * Number(it.unit_price), 0);
    db.prepare("UPDATE service_requests SET estimated_fee = ?, updated_at = datetime('now') WHERE id = ?")
      .run(Math.round(total * 100) / 100, requestId);
    return { items, total };
  });
}

function getPriorRecordsBySerial(requestId, serialNumber) {
  const sn = cleanStr(serialNumber, 80);
  if (!sn) return [];
  return db.prepare(`
    SELECT sr.id, sr.tracking_number, sr.service_status, sr.warranty_months, sr.updated_at, d.brand, d.model
    FROM service_requests sr
    JOIN devices d ON d.id = sr.device_id
    WHERE UPPER(TRIM(d.serial_number)) = UPPER(?) AND sr.id != ?
    ORDER BY sr.created_at DESC
    LIMIT 5
  `).all(sn, requestId);
}

function createNotification(userId, messageKey, meta = {}) {
  if (!userId) return;
  db.prepare('INSERT INTO notifications (user_id, message_key, meta_json) VALUES (?, ?, ?)')
    .run(userId, messageKey, JSON.stringify(meta));
}

function notifyAdmins(messageKey, meta = {}) {
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all();
  for (const a of admins) {
    createNotification(a.id, messageKey, meta);
  }
}

module.exports = {
  REQUEST_SELECT_SQL,
  CHECKLIST_KEYS,
  formatRequestRow,
  getRequestHistory,
  getRequestPayments,
  getRequestItems,
  getRequestMessages,
  sanitizeChecklist,
  addServiceItem,
  deleteServiceItem,
  getPriorRecordsBySerial,
  createNotification,
  notifyAdmins
};
