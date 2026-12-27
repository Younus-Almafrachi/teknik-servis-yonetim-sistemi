const path = require('path');
const fs = require('fs');
const express = require('express');
const { db, UPLOADS_DIR } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { parsePhotosJson } = require('../utils/constants');

const router = express.Router();

router.get('/:filename', requireAuth, (req, res) => {
  const filename = path.basename(req.params.filename || '');
  if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return res.status(400).json({ errorCode: 'INVALID_FILE' });
  }

  const filePath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ errorCode: 'FILE_NOT_FOUND' });
  }

  if (req.user.role !== 'admin') {
    const requests = db.prepare(`
      SELECT customer_id, technician_id, photos_json, repair_photos_json
      FROM service_requests
      WHERE photos_json LIKE ? OR repair_photos_json LIKE ?
    `).all(`%${filename}%`, `%${filename}%`);

    const authorized = requests.some((r) => {
      const photos = [...parsePhotosJson(r.photos_json), ...parsePhotosJson(r.repair_photos_json)];
      if (!photos.includes(filename)) return false;
      if (req.user.role === 'customer') return r.customer_id === req.user.customer_id;
      if (req.user.role === 'technician') return r.technician_id === req.user.technician_id;
      return false;
    });

    if (!authorized) {
      return res.status(403).json({ errorCode: 'FORBIDDEN' });
    }
  }

  return res.sendFile(filePath);
});

module.exports = router;
