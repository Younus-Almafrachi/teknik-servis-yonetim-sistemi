const SERVICE_STATUSES = [
  'waiting',
  'inspecting',
  'waiting_parts',
  'repairing',
  'completed',
  'delivered'
];

const APPROVAL_STATUSES = ['pending', 'accepted', 'rejected'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const DEVICE_TYPES = [
  'laptop',
  'desktop',
  'smartphone',
  'tablet',
  'monitor',
  'printer',
  'console',
  'other'
];
const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'];
const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'online'];
const LANGUAGES = ['tr', 'en', 'de', 'fr'];

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function cleanStr(val, maxLen = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function toNonNegativeNumber(val, fallback = 0) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num * 100) / 100;
}

function parsePhotosJson(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

module.exports = {
  SERVICE_STATUSES,
  APPROVAL_STATUSES,
  PRIORITIES,
  DEVICE_TYPES,
  PAYMENT_STATUSES,
  PAYMENT_METHODS,
  LANGUAGES,
  isValidEmail,
  cleanStr,
  toNonNegativeNumber,
  parsePhotosJson
};
