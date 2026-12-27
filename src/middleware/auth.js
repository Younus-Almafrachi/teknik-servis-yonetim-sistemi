const { db } = require('../db');

function attachUser(req, res, next) {
  if (!req.session || !req.session.userId) {
    req.user = null;
    return next();
  }

  const user = db.prepare(`
    SELECT id, full_name, email, role, phone, is_active, preferred_lang, created_at
    FROM users
    WHERE id = ?
  `).get(req.session.userId);

  if (!user || !user.is_active) {
    req.session.destroy(() => {});
    req.user = null;
    return next();
  }

  if (user.role === 'customer') {
    const cust = db.prepare('SELECT id, address, company_name FROM customers WHERE user_id = ?').get(user.id);
    if (!cust) {
      req.user = null;
      return next();
    }
    user.customer_id = cust.id;
    user.address = cust.address;
    user.company_name = cust.company_name;
  } else if (user.role === 'technician') {
    const tech = db.prepare('SELECT id, specialty, experience_years, status, notes FROM technicians WHERE user_id = ?').get(user.id);
    if (!tech || tech.status !== 'active') {
      req.session.destroy(() => {});
      req.user = null;
      return next();
    }
    user.technician_id = tech.id;
    user.specialty = tech.specialty;
    user.experience_years = tech.experience_years;
    user.tech_status = tech.status;
  }

  req.user = user;
  return next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ errorCode: 'AUTH_REQUIRED' });
  }
  return next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ errorCode: 'AUTH_REQUIRED' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ errorCode: 'FORBIDDEN' });
    }
    return next();
  };
}

module.exports = {
  attachUser,
  requireAuth,
  requireRole
};
