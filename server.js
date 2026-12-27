const path = require('path');
const express = require('express');
const session = require('express-session');
const { SQLiteSessionStore } = require('./src/db');
const { attachUser } = require('./src/middleware/auth');

const authRoutes = require('./src/routes/auth');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');
const technicianRoutes = require('./src/routes/technician');
const customerRoutes = require('./src/routes/customer');
const attachmentRoutes = require('./src/routes/attachments');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  name: 'fixpro.sid',
  secret: process.env.SESSION_SECRET || 'fixpro-secure-session-key-2026',
  resave: false,
  saveUninitialized: false,
  store: new SQLiteSessionStore(),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

app.use(attachUser);

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/technician', technicianRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/attachments', attachmentRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ errorCode: 'NOT_FOUND' });
});

const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ errorCode: 'SERVER_ERROR' });
});

app.listen(PORT, () => {
  console.log(`FIXPRO server running on http://localhost:${PORT}`);
});
