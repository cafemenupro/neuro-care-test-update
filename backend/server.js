'use strict';
/**
 * Neuro Care Test - server
 * Sattya Vijayate Bahu Uddeshiya Seva Bhavi Mandal Sanstha
 * Zero dependencies: Node.js 18+ is enough.   Start:  node server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const MongoStorage = require('./storage');
const { buildSeedQuestions, DOMAINS } = require('./seed');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const MONGODB_URI = process.env.MONGODB_URI;
const PUBLIC_DIR = path.join(__dirname, '..', 'frontend');
const IMAGE_ASSETS = Object.freeze({
  '/images/bg sanstha.png': path.join(PUBLIC_DIR, 'images', 'bg sanstha.png'),
  '/images/logo sanstha.png': path.join(PUBLIC_DIR, 'images', 'logo sanstha.png'),
  '/images/paytm QR.jpeg': path.join(PUBLIC_DIR, 'images', 'paytm QR.jpeg')
});
const ALLOWED_ORIGINS = new Set(
  [process.env.FRONTEND_URL, process.env.ADMIN_FRONTEND_URL]
    .flatMap(value => (value || '').split(','))
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const NEURO_TEST_LIMIT_MS = 45 * 60 * 1000;
const STUDENT_HISTORY_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;
const PAYMENT_PROOF_MAX_BYTES = 2 * 1024 * 1024;
const TEST_FEES = Object.freeze({ neuro: 149, iq: 200 });
const TERMS_VERSION = 'nct-2026-12-14-v3';

const TESTS = { neuro: 'Neuro Care Test', iq: 'IQ Test' };
const SOCIAL_KEYS = ['instagram', 'youtube', 'whatsapp', 'email'];
const SOCIAL_DEFAULTS = Object.freeze({
  instagram: 'https://www.instagram.com/reyansh_look07?evlk=MTdlMXE2Mm83d2wwNA%3D%3D&utm_source=qr',
  youtube: 'https://youtu.be/ArJcX28hIJ4?si=gCwZQMIo784c4Xso',
  whatsapp: 'https://wa.me/918857061397',
  email: 'mailto:tusharingle5555@gmail.com'
});

// ---------------------------------------------------------------- helpers
const httpErr = (status, message) => Object.assign(new Error(message), { status });
const now = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 32);
  return salt.toString('hex') + ':' + hash.toString('hex');
}
function verifyPassword(pw, stored) {
  try {
    const [saltHex, hashHex] = String(stored).split(':');
    const hash = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 32);
    const expected = Buffer.from(hashHex, 'hex');
    return hash.length === expected.length && crypto.timingSafeEqual(hash, expected);
  } catch (e) { return false; }
}
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

// ---------------------------------------------------------------- database
let db;
let storage;
let storageReady;
function freshDb() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      loaded.questions = loaded.questions.filter(q => q.test !== 'neuro')
        .concat(buildSeedQuestions().filter(q => q.test === 'neuro'));
      return loaded;
    }
    catch (e) {
      const bak = DB_FILE + '.corrupt-' + Date.now();
      fs.copyFileSync(DB_FILE, bak);
      console.error('db.json corrupt - backup saved to', bak);
    }
  }
  const adminPass = String(process.env.ADMIN_PASSWORD || '');
  if (adminPass.length < 12) {
    throw new Error('Set ADMIN_PASSWORD to a unique password of at least 12 characters before initializing the database.');
  }
  const fresh = {
    students: [],
    questions: buildSeedQuestions(),
    sessions: {},
    seq: 0,
    settings: {
      social: { ...Object.fromEntries(SOCIAL_KEYS.map(k => [k, ''])), ...SOCIAL_DEFAULTS },
      admin: {
        username: (process.env.ADMIN_USER || 'admin').toLowerCase(),
        passHash: hashPassword(adminPass),
        mustChange: false
      }
    }
  };
  return fresh;
}
const save = () => storage.save(db);

async function connectStorage() {
  if (!MONGODB_URI) throw new Error('MONGODB_URI is required. Set it in the deployment environment.');
  if (!storageReady) {
    storage = new MongoStorage(MONGODB_URI);
    storageReady = storage.connect();
  }
  await storageReady;
}

async function reloadDatabase() {
  db = await storage.load();
  if (!db) {
    db = freshDb();
    await save();
  }
  const removedSocialKeys = ['x', 'linkedin', 'telegram', 'facebook'];
  let migrationChanged = false;
  db.settings.social = db.settings.social || {};
  for (const key of removedSocialKeys) {
    if (Object.prototype.hasOwnProperty.call(db.settings.social || {}, key)) {
      delete db.settings.social[key];
      migrationChanged = true;
    }
  }
  for (const [key, value] of Object.entries(SOCIAL_DEFAULTS)) {
    if (!db.settings.social[key]) {
      db.settings.social[key] = value;
      migrationChanged = true;
    }
  }
  const initialAdminPassword = String(process.env.ADMIN_PASSWORD || '');
  if (db.settings.admin.mustChange && initialAdminPassword.length >= 12) {
    db.settings.admin.passHash = hashPassword(initialAdminPassword);
    db.settings.admin.mustChange = false;
    for (const [key, session] of Object.entries(db.sessions || {})) {
      if (session.role === 'admin') delete db.sessions[key];
    }
    migrationChanged = true;
  }
  for (const s of db.students) {
    if (s.status === 'approved' && (!s.payment || s.payment.status !== 'approved')) {
      s.payment = s.payment || { status: 'not_submitted', amount: TEST_FEES[s.test] };
      s.status = 'pending';
      migrationChanged = true;
    }
  }
  if (migrationChanged) await save();
  await purgeExpiredStudentHistory();
}

async function purgeExpiredStudentHistory() {
  if (!db || !Array.isArray(db.students)) return 0;
  const cutoff = Date.now() - STUDENT_HISTORY_LIMIT_MS;
  const expiredIds = new Set();
  db.students = db.students.filter(s => {
    const basis = s.submittedAt || s.createdAt;
    const timestamp = Date.parse(basis);
    if (Number.isFinite(timestamp) && timestamp < cutoff) {
      expiredIds.add(s.id);
      return false;
    }
    return true;
  });
  if (!expiredIds.size) return 0;
  for (const [key, session] of Object.entries(db.sessions || {})) {
    if (session.role === 'student' && expiredIds.has(session.id)) delete db.sessions[key];
  }
  await save();
  return expiredIds.size;
}

// ---------------------------------------------------------------- rate limit
const hits = new Map();
function limited(key, max, windowMs) {
  const t = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < t) { hits.set(key, { n: 1, reset: t + windowMs }); return false; }
  h.n++;
  return h.n > max;
}
function failedLimited(key) { const h = hits.get(key); return !!(h && h.reset > Date.now() && h.n >= 8); }
function addFail(key) { const t = Date.now(); const h = hits.get(key); if (!h || h.reset < t) hits.set(key, { n: 1, reset: t + 10 * 60e3 }); else h.n++; }
setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.reset < t) hits.delete(k); }, 60e3).unref();

// ---------------------------------------------------------------- sessions
async function newSession(role, id) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[sha(token)] = { role, id, exp: Date.now() + (role === 'admin' ? 8 : 12) * 3600e3 };
  const t = Date.now();
  for (const k of Object.keys(db.sessions)) if (db.sessions[k].exp < t) delete db.sessions[k];
  await save();
  return token;
}
function auth(req, role) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const key = sha(token);
  const s = db.sessions[key];
  if (!s || s.exp < Date.now()) { if (s) delete db.sessions[key]; throw httpErr(401, 'Session expired. Please login again.'); }
  if (role && s.role !== role) throw httpErr(403, 'Not allowed');
  return { ...s, key };
}

// ---------------------------------------------------------------- domain logic
const questionsFor = test => db.questions.filter(q => q.test === test);
const getStudent = id => db.students.find(s => s.id === id);

function pubStudent(s) {
  const qs = questionsFor(s.test);
  const ids = new Set(qs.map(q => q.id));
  return {
    id: s.id, roll: s.roll, fullName: s.fullName, email: s.email, mobile: s.mobile,
    test: s.test, testName: TESTS[s.test], username: s.username, status: s.status,
    createdAt: s.createdAt, approvedAt: s.approvedAt || null, rejectedAt: s.rejectedAt || null,
    startedAt: s.startedAt || null, submittedAt: s.submittedAt || null,
    payment: {
      status: s.payment ? s.payment.status : 'not_submitted',
      amount: TEST_FEES[s.test],
      utr: s.payment ? s.payment.utr || null : null,
      submittedAt: s.payment ? s.payment.submittedAt || null : null,
      verifiedAt: s.payment ? s.payment.verifiedAt || null : null,
      rejectedAt: s.payment ? s.payment.rejectedAt || null : null
    },
    termsAcceptedAt: s.termsAcceptedAt || null,
    termsVersion: s.termsVersion || null,
    securityViolationCount: s.securityViolationCount || 0,
    securityAutoSubmitted: !!s.securityAutoSubmitted,
    securityAutoSubmitReason: s.securityAutoSubmitReason || null,
    timeLimitSubmitted: !!s.timeLimitSubmitted,
    totalQuestions: qs.length,
    answeredCount: Object.keys(s.answers || {}).filter(k => ids.has(k)).length
  };
}

function buildItems(qs, answers) {
  return qs.map((q, i) => ({
    no: i + 1, id: q.id, text: q.text, options: q.options,
    chosen: Number.isInteger(answers[q.id]) ? answers[q.id] : null,
    correct: q.correct == null ? null : q.correct,
    weights: q.weights || null, domain: q.domain || null
  }));
}

function testLimitMs(test) {
  return test === 'neuro' ? NEURO_TEST_LIMIT_MS : null;
}

function remainingTestMs(s) {
  const limit = testLimitMs(s.test);
  if (!limit) return null;
  if (!s.startedAt) return limit;
  return Math.max(0, limit - (Date.now() - new Date(s.startedAt).getTime()));
}

async function finalizeTimedOutTest(s, reason) {
  if (s.status !== 'approved' || s.test !== 'neuro') return false;
  if (remainingTestMs(s) > 0) return false;
  const qs = questionsFor(s.test);
  s.snapshot = buildItems(qs, s.answers || {});
  s.result = computeResult(s.test, s.snapshot);
  s.status = 'completed';
  s.submittedAt = now();
  s.timeLimitSubmitted = true;
  s.timeLimitReason = reason || '45-minute limit reached';
  await save();
  return true;
}

function computeResult(test, items) {
  const total = items.length;
  const answered = items.filter(i => i.chosen !== null).length;
  if (test === 'iq') {
    const correct = items.filter(i => i.chosen !== null && i.chosen === i.correct).length;
    const percent = total ? Math.round(correct / total * 1000) / 10 : 0;
    const band = percent >= 85 ? 'Exceptional' : percent >= 70 ? 'Above Average' : percent >= 50 ? 'Average' : percent >= 35 ? 'Below Average' : 'Needs Support';
    return { type: 'iq', total, answered, correct, wrong: answered - correct, score: correct, max: total, percent, band };
  }
  const dom = {};
  let score = 0, max = 0;
  for (const i of items) {
    const w = i.weights || [];
    const mx = w.length ? Math.max(...w) : 0;
    const got = i.chosen !== null && w[i.chosen] != null ? w[i.chosen] : 0;
    const key = i.domain || 'general';
    dom[key] = dom[key] || { key, label: DOMAINS[key] || key, score: 0, max: 0 };
    dom[key].score += got; dom[key].max += mx;
    score += got; max += mx;
  }
  const domains = Object.values(dom).map(d => ({ ...d, percent: d.max ? Math.round(d.score / d.max * 1000) / 10 : 0 }));
  const percent = max ? Math.round(score / max * 1000) / 10 : 0;
  const band = percent >= 75 ? 'Strong' : percent >= 55 ? 'Balanced' : percent >= 40 ? 'Needs Guidance' : 'Needs Attention';
  return { type: 'neuro', total, answered, score, max, percent, band, domains };
}

function validateQuestion(b, test) {
  const text = clean(b.text, 600);
  if (text.length < 3) throw httpErr(400, 'Question text is too short.');
  if (!Array.isArray(b.options) || b.options.length < 2 || b.options.length > 6) throw httpErr(400, 'Options: 2 to 6 required.');
  const options = b.options.map(o => clean(o, 250));
  if (options.some(o => !o)) throw httpErr(400, 'Options cannot be empty.');
  const q = { text, options, correct: null, weights: null, domain: null };
  if (test === 'iq') {
    const c = b.correct === null || b.correct === undefined || b.correct === '' ? NaN : Number(b.correct);
    if (!Number.isInteger(c) || c < 0 || c >= options.length) throw httpErr(400, 'Select the correct answer.');
    q.correct = c;
  } else {
    const w = Array.isArray(b.weights) ? b.weights.map(Number) : [];
    if (w.length !== options.length || w.some(x => !Number.isInteger(x) || x < 0 || x > 10)) throw httpErr(400, 'Give a score (0-10) for each option.');
    q.weights = w;
    q.domain = DOMAINS[b.domain] ? b.domain : 'general';
  }
  return q;
}

function parseBulk(text, test) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const questions = [], errors = [];
  blocks.forEach((block, bi) => {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    const qText = lines.shift().replace(/^(q(uestion)?\s*)?\d+\s*[\).:\-]\s*/i, '').replace(/^q\s*[\).:\-]\s*/i, '');
    const options = []; let correct = null, weights = null, domain = 'general';
    for (const l of lines) {
      let m;
      if ((m = l.match(/^(ans(wer)?|correct)\s*[:\-=]\s*(.+)$/i))) {
        const v = m[3].trim();
        if (/^[a-f]$/i.test(v)) correct = v.toUpperCase().charCodeAt(0) - 65;
        else if (/^\d+$/.test(v)) correct = Number(v) - 1;
      } else if ((m = l.match(/^(score|weights?|points?)\s*[:\-=]\s*(.+)$/i))) {
        weights = m[2].split(/[,\s]+/).filter(Boolean).map(Number);
      } else if ((m = l.match(/^domain\s*[:\-=]\s*(\w+)/i))) {
        if (DOMAINS[m[1].toLowerCase()]) domain = m[1].toLowerCase();
      } else {
        options.push(l.replace(/^([A-Fa-f]|\d)\s*[\)\.:\-]\s*/, ''));
      }
    }
    try {
      if (test === 'neuro' && !weights) weights = options.map((_, i) => options.length - i);
      questions.push(validateQuestion({ text: qText, options, correct, weights, domain }, test));
    } catch (e) { errors.push(`Question block ${bi + 1}: ${e.message}`); }
  });
  return { questions, errors };
}

function socialClean(k, v) {
  v = clean(v, 300);
  if (!v) return '';
  if (k === 'whatsapp' && /^\+?[\d\s\-]{10,16}$/.test(v)) return 'https://wa.me/' + v.replace(/\D/g, '');
  if (k === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'mailto:' + v;
  if (/^https:\/\//i.test(v) || (k === 'email' && /^mailto:/i.test(v))) return v;
  throw httpErr(400, `${k}: please enter a full link starting with https://`);
}

function csvCell(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

// ---------------------------------------------------------------- API
async function readJson(req, maxBytes = 1.5e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > maxBytes) { reject(httpErr(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(httpErr(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function decodePaymentProof(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ''));
  if (!match) throw httpErr(400, 'Upload a PNG, JPEG or WebP payment screenshot.');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > PAYMENT_PROOF_MAX_BYTES || bytes.toString('base64') !== match[2]) {
    throw httpErr(400, 'Payment screenshot must be a valid image no larger than 2 MB.');
  }
  const mime = match[1];
  const validSignature =
    (mime === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
    (mime === 'image/webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP');
  if (!validSignature) throw httpErr(400, 'The uploaded file does not match an allowed image format.');
  return { mime, data: bytes.toString('base64') };
}
function send(res, status, obj, extra) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(extra || {}) });
  res.end(JSON.stringify(obj));
}
const clientIp = req => (TRUST_PROXY && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || 'x';

async function api(req, res, pathname, query) {
  const method = req.method;
  const ip = clientIp(req);
  let m;

  // ---------- public
  if (method === 'GET' && pathname === '/api/settings') return send(res, 200, { social: db.settings.social, tests: TESTS, fees: TEST_FEES });

  if (method === 'POST' && pathname === '/api/register') {
    if (limited('reg:' + ip, 20, 3600e3)) throw httpErr(429, 'Too many attempts. Try again later.');
    const b = await readJson(req);
    const fullName = clean(b.fullName, 80), email = clean(b.email, 120).toLowerCase(), mobile = clean(b.mobile, 15).replace(/\D/g, '');
    const username = clean(b.username, 30).toLowerCase(), password = String(b.password || '');
    if (fullName.length < 3) throw httpErr(400, 'Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw httpErr(400, 'Please enter a valid email address.');
    if (!/^[6-9]\d{9}$/.test(mobile)) throw httpErr(400, 'Enter a valid 10-digit mobile number.');
    if (!TESTS[b.test]) throw httpErr(400, 'Please choose a test.');
    if (b.termsAccepted !== true) throw httpErr(400, 'Please accept the Terms & Conditions before registering.');
    if (!/^[a-z0-9_.]{4,20}$/.test(username)) throw httpErr(400, 'Username: 4-20 letters, numbers, _ or .');
    if (username === db.settings.admin.username || db.students.some(s => s.username === username)) throw httpErr(409, 'This username is already taken. Try another one.');
    if (password.length < 6 || password.length > 64) throw httpErr(400, 'Password must be at least 6 characters.');
    const s = {
      id: crypto.randomBytes(8).toString('hex'), roll: 'NCT-' + String(++db.seq).padStart(4, '0'),
      fullName, email, mobile, test: b.test, username, passHash: hashPassword(password),
      status: 'pending', createdAt: now(), answers: {},
      payment: { status: 'not_submitted', amount: TEST_FEES[b.test] },
      termsAcceptedAt: now(), termsVersion: TERMS_VERSION
    };
    db.students.push(s); await save();
    return send(res, 201, { ok: true, student: pubStudent(s) });
  }

  if (method === 'POST' && pathname === '/api/login') {
    const b = await readJson(req);
    const username = clean(b.username, 30).toLowerCase();
    const k = 'login:' + ip;
    if (failedLimited(k)) throw httpErr(429, 'Too many wrong attempts. Please wait 10 minutes.');
    const s = db.students.find(x => x.username === username);
    if (!s || !verifyPassword(b.password, s.passHash)) { addFail(k); throw httpErr(401, 'Wrong username or password.'); }
    return send(res, 200, { token: await newSession('student', s.id), student: pubStudent(s) });
  }

  if (method === 'POST' && pathname === '/api/admin/login') {
    const b = await readJson(req);
    const k = 'alogin:' + ip;
    if (failedLimited(k)) throw httpErr(429, 'Too many wrong attempts. Please wait 10 minutes.');
    const a = db.settings.admin;
    if (a.mustChange) throw httpErr(503, 'Admin access is disabled. Configure ADMIN_PASSWORD in the backend environment before logging in.');
    if (clean(b.username, 30).toLowerCase() !== a.username || !verifyPassword(b.password, a.passHash)) { addFail(k); throw httpErr(401, 'Wrong admin username or password.'); }
    return send(res, 200, { token: await newSession('admin', 'admin'), mustChange: !!a.mustChange });
  }

  if (method === 'POST' && pathname === '/api/logout') {
    try {
      const s = auth(req);
      delete db.sessions[s.key];
      await save();
    } catch (e) {
      if (e.status !== 401) throw e;
    }
    return send(res, 200, { ok: true });
  }

  // ---------- student
  if (method === 'GET' && pathname === '/api/me') {
    const s = getStudent(auth(req, 'student').id);
    if (!s) throw httpErr(401, 'Account not found.');
    return send(res, 200, { student: pubStudent(s) });
  }

  if (method === 'POST' && pathname === '/api/payment/proof') {
    const s = getStudent(auth(req, 'student').id);
    if (!s) throw httpErr(401, 'Account not found.');
    if (s.status !== 'pending') throw httpErr(403, 'Payment proof can only be submitted before test approval.');
    if (s.payment && s.payment.status === 'submitted') throw httpErr(409, 'Your payment proof is already waiting for admin verification.');
    if (limited('payment:' + s.id, 5, 3600e3)) throw httpErr(429, 'Too many payment proof attempts. Try again later.');
    const b = await readJson(req, 3 * 1024 * 1024);
    const utr = clean(b.utr, 80).toUpperCase().replace(/\s/g, '');
    if (!/^[A-Z0-9][A-Z0-9/-]{5,79}$/.test(utr)) throw httpErr(400, 'Enter a valid UTR / transaction ID (6-80 letters, numbers, / or -).');
    const duplicate = db.students.some(x => x.id !== s.id && x.payment && x.payment.utr === utr);
    if (duplicate) throw httpErr(409, 'This UTR / transaction ID has already been submitted.');
    const proof = decodePaymentProof(b.screenshot);
    s.payment = {
      status: 'submitted',
      amount: TEST_FEES[s.test],
      utr,
      submittedAt: now(),
      proof
    };
    await save();
    return send(res, 200, { ok: true, student: pubStudent(s) });
  }

  if (method === 'GET' && pathname === '/api/exam') {
    const s = getStudent(auth(req, 'student').id);
    if (!s) throw httpErr(401, 'Account not found.');
    if (s.status === 'completed') throw httpErr(409, 'You have already submitted this test.');
    if (s.status !== 'approved') throw httpErr(403, 'Admin approval is pending. You cannot start the test yet.');
    if (!s.payment || s.payment.status !== 'approved') throw httpErr(403, 'Payment must be verified by the admin before you can start the test.');
    const qs = questionsFor(s.test);
    if (!qs.length) throw httpErr(409, 'No questions available. Please contact the admin.');
    if (!s.startedAt) { s.startedAt = now(); await save(); }
    if (await finalizeTimedOutTest(s, '45-minute Neuro Care Test limit reached')) {
      throw httpErr(409, 'Your 45-minute test time is over. The test was submitted automatically.');
    }
    return send(res, 200, {
      testName: TESTS[s.test], student: pubStudent(s),
      questions: qs.map(q => ({ id: q.id, text: q.text, options: q.options })),
      answers: s.answers || {},
      elapsedMs: Date.now() - new Date(s.startedAt).getTime(),
      timeLimitMs: testLimitMs(s.test),
      remainingMs: remainingTestMs(s)
    });
  }

  if (method === 'POST' && pathname === '/api/answer') {
    const s = getStudent(auth(req, 'student').id);
    if (!s || s.status !== 'approved') throw httpErr(403, 'Test is not active.');
    if (!s.payment || s.payment.status !== 'approved') throw httpErr(403, 'Payment has not been verified.');
    if (s.test === 'neuro' && remainingTestMs(s) <= 0) {
      await finalizeTimedOutTest(s, '45-minute Neuro Care Test limit reached');
      throw httpErr(409, 'Your 45-minute test time is over. The test was submitted automatically.');
    }
    const b = await readJson(req);
    const q = questionsFor(s.test).find(x => x.id === b.qid);
    if (!q || !Number.isInteger(b.choice) || b.choice < 0 || b.choice >= q.options.length) throw httpErr(400, 'Invalid answer.');
    s.answers = s.answers || {}; s.answers[q.id] = b.choice; await save();
    return send(res, 200, { ok: true });
  }

  if (method === 'POST' && pathname === '/api/security/event') {
    const s = getStudent(auth(req, 'student').id);
    if (!s || s.status !== 'approved') throw httpErr(403, 'Test is not active.');
    const b = await readJson(req);
    const allowed = new Set(['tab-hidden', 'window-blur', 'fullscreen-exit', 'screenshot-attempt', 'recording-attempt', 'devtools-attempt', 'print-attempt']);
    const type = allowed.has(String(b.type || '')) ? String(b.type) : 'security-event';
    s.securityEvents = Array.isArray(s.securityEvents) ? s.securityEvents : [];
    s.securityEvents.push({ type, at: now(), detail: clean(b.detail, 180) });
    s.securityEvents = s.securityEvents.slice(-20);
    s.securityViolationCount = Number.isInteger(s.securityViolationCount) ? s.securityViolationCount + 1 : 1;

    const captureAttempt = ['screenshot-attempt', 'recording-attempt', 'print-attempt'].includes(type);
    if (captureAttempt || s.securityViolationCount >= 3) {
      const qs = questionsFor(s.test);
      s.answers = s.answers || {};
      if (b.answers && typeof b.answers === 'object') {
        for (const q of qs) {
          const c = b.answers[q.id];
          if (Number.isInteger(c) && c >= 0 && c < q.options.length) s.answers[q.id] = c;
        }
      }
      s.snapshot = buildItems(qs, s.answers);
      s.result = computeResult(s.test, s.snapshot);
      s.status = 'completed';
      s.submittedAt = now();
      s.securityAutoSubmitted = true;
      s.securityAutoSubmitReason = captureAttempt ? type : 'multiple-security-violations';
      await save();
      return send(res, 200, { ok: true, terminated: true, reason: s.securityAutoSubmitReason, violationCount: s.securityViolationCount });
    }
    await save();
    return send(res, 200, { ok: true, terminated: false, violationCount: s.securityViolationCount });
  }

  if (method === 'POST' && pathname === '/api/submit') {
    const s = getStudent(auth(req, 'student').id);
    if (!s || s.status !== 'approved') throw httpErr(403, 'Test is not active.');
    if (!s.payment || s.payment.status !== 'approved') throw httpErr(403, 'Payment has not been verified.');
    const b = await readJson(req);
    const qs = questionsFor(s.test);
    s.answers = s.answers || {};
    if (b.answers && typeof b.answers === 'object') {
      for (const q of qs) { const c = b.answers[q.id]; if (Number.isInteger(c) && c >= 0 && c < q.options.length) s.answers[q.id] = c; }
    }
    if (await finalizeTimedOutTest(s, '45-minute Neuro Care Test limit reached')) {
      return send(res, 200, { ok: true, timedOut: true });
    }
    s.snapshot = buildItems(qs, s.answers);
    s.result = computeResult(s.test, s.snapshot);
    s.status = 'completed'; s.submittedAt = now(); await save();
    return send(res, 200, { ok: true });
  }

  // ---------- admin
  if (pathname.startsWith('/api/admin/')) {
    auth(req, 'admin');

    if (method === 'GET' && pathname === '/api/admin/summary') {
      const c = { total: db.students.length, pending: 0, approved: 0, completed: 0, rejected: 0 };
      const byTest = { neuro: 0, iq: 0 };
      for (const s of db.students) { c[s.status]++; byTest[s.test]++; }
      const recent = db.students.slice(-6).reverse().map(pubStudent);
      return send(res, 200, { counts: c, byTest, recent, mustChange: !!db.settings.admin.mustChange, historyRetentionDays: 30, questionCounts: { neuro: questionsFor('neuro').length, iq: questionsFor('iq').length } });
    }

    if (method === 'GET' && pathname === '/api/admin/students') {
      const list = db.students.slice().reverse().map(s => ({ ...pubStudent(s), result: s.result ? { percent: s.result.percent, score: s.result.score, max: s.result.max, band: s.result.band, type: s.result.type } : null }));
      return send(res, 200, { students: list });
    }

    if (method === 'DELETE' && pathname === '/api/admin/students') {
      const deleted = db.students.length;
      db.students = [];
      db.seq = 0;
      for (const [key, session] of Object.entries(db.sessions || {})) {
        if (session.role === 'student') delete db.sessions[key];
      }
      await save();
      return send(res, 200, { ok: true, deleted });
    }

    if (method === 'GET' && pathname === '/api/admin/export.csv') {
      const head = ['Roll No', 'Full Name', 'Email', 'Mobile', 'Test', 'Username', 'Status', 'Terms Accepted', 'Terms Version', 'Payment Status', 'Fee', 'UTR', 'Payment Submitted', 'Payment Verified', 'Registered', 'Approved', 'Started', 'Submitted', 'Score', 'Percent', 'Band', 'Security Violations', 'Auto Submitted', 'Auto Submit Reason'];
      const rows = db.students.map(s => [s.roll, s.fullName, s.email, s.mobile, TESTS[s.test], s.username, s.status, s.termsAcceptedAt || '', s.termsVersion || '', s.payment ? s.payment.status : 'not_submitted', TEST_FEES[s.test], s.payment ? s.payment.utr || '' : '', s.payment ? s.payment.submittedAt || '' : '', s.payment ? s.payment.verifiedAt || '' : '', s.createdAt, s.approvedAt || '', s.startedAt || '', s.submittedAt || '', s.result ? `${s.result.score}/${s.result.max}` : '', s.result ? s.result.percent : '', s.result ? s.result.band : '', s.securityViolationCount || 0, s.securityAutoSubmitted ? 'Yes' : 'No', s.securityAutoSubmitReason || '']);
      const csv = '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="students.csv"', 'Cache-Control': 'no-store' });
      return res.end(csv);
    }

    if ((m = pathname.match(/^\/api\/admin\/students\/([a-f0-9]+)$/))) {
      const s = getStudent(m[1]);
      if (!s) throw httpErr(404, 'Student not found');
      if (method === 'GET') {
        const items = s.snapshot || buildItems(questionsFor(s.test), s.answers || {});
        const result = s.result || (s.startedAt ? computeResult(s.test, items) : null);
        return send(res, 200, { student: pubStudent(s), items, result, final: !!s.result, payment: s.payment || null });
      }
      if (method === 'DELETE') { db.students = db.students.filter(x => x.id !== s.id); for (const k of Object.keys(db.sessions)) if (db.sessions[k].id === s.id) delete db.sessions[k]; await save(); return send(res, 200, { ok: true }); }
    }

    if (method === 'POST' && (m = pathname.match(/^\/api\/admin\/students\/([a-f0-9]+)\/(approve|reject|reject-payment|reset|password)$/))) {
      const s = getStudent(m[1]);
      if (!s) throw httpErr(404, 'Student not found');
      const act = m[2];
      if (act === 'approve') {
        if (s.status === 'completed') throw httpErr(409, 'Test already completed. Use "Allow retake" if needed.');
        if (!s.payment || s.payment.status !== 'submitted') throw httpErr(409, 'A submitted payment proof must be reviewed before the test can be approved.');
        s.payment.status = 'approved';
        s.payment.verifiedAt = now();
        s.payment.verifiedBy = 'admin';
        s.status = 'approved'; s.approvedAt = now(); s.rejectedAt = null;
      } else if (act === 'reject-payment') {
        if (s.status !== 'pending' || !s.payment || s.payment.status !== 'submitted') throw httpErr(409, 'There is no pending payment proof to reject.');
        s.payment.status = 'rejected';
        s.payment.rejectedAt = now();
      } else if (act === 'reject') {
        if (s.status === 'completed') throw httpErr(409, 'Test already completed.');
        s.status = 'rejected'; s.rejectedAt = now();
      } else if (act === 'reset') {
        const paymentVerified = s.payment && s.payment.status === 'approved';
        s.status = paymentVerified ? 'approved' : 'pending'; s.answers = {}; s.startedAt = null; s.submittedAt = null;
        if (!paymentVerified) s.payment = { status: 'not_submitted', amount: TEST_FEES[s.test] };
        delete s.snapshot; delete s.result; delete s.securityAutoSubmitted; delete s.securityAutoSubmitReason;
        delete s.timeLimitSubmitted; delete s.timeLimitReason;
        s.securityViolationCount = 0; s.securityEvents = [];
        s.approvedAt = s.approvedAt || now();
      } else {
        const b = await readJson(req);
        const pw = String(b.password || '');
        if (pw.length < 6 || pw.length > 64) throw httpErr(400, 'Password must be at least 6 characters.');
        s.passHash = hashPassword(pw);
        for (const k of Object.keys(db.sessions)) if (db.sessions[k].id === s.id) delete db.sessions[k];
      }
      await save();
      return send(res, 200, { student: pubStudent(s) });
    }

    // questions
    if (method === 'GET' && pathname === '/api/admin/questions') {
      const test = TESTS[query.get('test')] ? query.get('test') : 'neuro';
      return send(res, 200, { questions: questionsFor(test), domains: DOMAINS });
    }
    if (method === 'POST' && pathname === '/api/admin/questions') {
      const b = await readJson(req);
      if (!TESTS[b.test]) throw httpErr(400, 'Invalid test');
      const q = { id: 'q' + crypto.randomBytes(5).toString('hex'), test: b.test, ...validateQuestion(b, b.test) };
      db.questions.push(q); await save();
      return send(res, 201, { question: q });
    }
    if (method === 'POST' && pathname === '/api/admin/questions/import') {
      const b = await readJson(req);
      if (!TESTS[b.test]) throw httpErr(400, 'Invalid test');
      const { questions, errors } = parseBulk(b.text, b.test);
      if (errors.length) throw httpErr(400, errors.slice(0, 5).join(' | '));
      if (!questions.length) throw httpErr(400, 'No questions found in the text.');
      if (b.replace) db.questions = db.questions.filter(q => q.test !== b.test);
      for (const q of questions) db.questions.push({ id: 'q' + crypto.randomBytes(5).toString('hex'), test: b.test, ...q });
      await save();
      return send(res, 200, { added: questions.length });
    }
    if ((m = pathname.match(/^\/api\/admin\/questions\/(q[a-z0-9]+)$/))) {
      const idx = db.questions.findIndex(q => q.id === m[1]);
      if (idx < 0) throw httpErr(404, 'Question not found');
      if (method === 'PUT') {
        const b = await readJson(req);
        const old = db.questions[idx];
        db.questions[idx] = { id: old.id, test: old.test, ...validateQuestion(b, old.test) };
        await save(); return send(res, 200, { question: db.questions[idx] });
      }
      if (method === 'DELETE') { db.questions.splice(idx, 1); await save(); return send(res, 200, { ok: true }); }
    }

    // settings
    if (method === 'GET' && pathname === '/api/admin/settings') return send(res, 200, { social: db.settings.social, adminUsername: db.settings.admin.username });
    if (method === 'PUT' && pathname === '/api/admin/settings') {
      const b = await readJson(req);
      const social = {};
      for (const k of SOCIAL_KEYS) social[k] = socialClean(k, (b.social || {})[k]);
      db.settings.social = social; await save();
      return send(res, 200, { social });
    }
    if (method === 'POST' && pathname === '/api/admin/password') {
      const b = await readJson(req);
      const a = db.settings.admin;
      if (!verifyPassword(b.current, a.passHash)) throw httpErr(400, 'Current password is wrong.');
      const np = String(b.next || '');
      if (np.length < 12 || np.length > 64) throw httpErr(400, 'New password must be at least 12 characters.');
      a.passHash = hashPassword(np); a.mustChange = false;
      for (const [key, session] of Object.entries(db.sessions)) {
        if (session.role === 'admin') delete db.sessions[key];
      }
      await save();
      return send(res, 200, { ok: true });
    }
  }

  throw httpErr(404, 'Not found');
}

// ---------------------------------------------------------------- static
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.webp': 'image/webp', '.mp4': 'video/mp4' };
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"
};
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  let fp;
  try {
    const decoded = decodeURIComponent(rel);
    fp = IMAGE_ASSETS[decoded] || path.normalize(path.join(PUBLIC_DIR, decoded));
  } catch (e) { res.writeHead(400, SEC); return res.end('Bad request'); }
  if (!fp.startsWith(PUBLIC_DIR + path.sep) && !Object.values(IMAGE_ASSETS).includes(fp)) { res.writeHead(403, SEC); return res.end('Forbidden'); }
  const contentType = MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
  const cacheControl = fp.endsWith('.html') ? 'no-cache' : 'public, max-age=3600';
  if (path.extname(fp).toLowerCase() === '.mp4') {
    const range = req.headers.range;
    if (range) {
      return fs.stat(fp, (statError, stats) => {
        if (statError) {
          res.writeHead(404, { ...SEC, 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Not found');
        }
        const size = stats.size;
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match || (!match[1] && !match[2])) {
          res.writeHead(416, { ...SEC, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}` });
          return res.end();
        }
        let start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0);
        let end = match[2] ? Number(match[2]) : size - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || start > end) {
          res.writeHead(416, { ...SEC, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}` });
          return res.end();
        }
        end = Math.min(end, size - 1);
        res.writeHead(206, {
          ...SEC,
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Content-Length': end - start + 1,
          'Cache-Control': cacheControl
        });
        const stream = fs.createReadStream(fp, { start, end });
        stream.on('error', error => {
          console.error('Video stream failed:', error);
          if (!res.headersSent) {
            res.writeHead(500, { ...SEC, 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Video stream failed');
          } else {
            res.destroy(error);
          }
        });
        stream.pipe(res);
      });
    }
  }
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404, { ...SEC, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    res.writeHead(200, { ...SEC, 'Content-Type': contentType, 'Cache-Control': cacheControl, ...(path.extname(fp).toLowerCase() === '.mp4' ? { 'Accept-Ranges': 'bytes' } : {}) });
    res.end(data);
  });
}

// ---------------------------------------------------------------- boot
async function handleRequest(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = url.pathname;
    let searchParams = url.searchParams;

    if (pathname === '/healthz' || (pathname === '/api/index' && searchParams.has('_health'))) {
      res.writeHead(200, SEC); return res.end('ok');
    }

    if (pathname === '/api/index' && searchParams.has('_asset')) {
      const asset = searchParams.get('_asset').replace(/^\/+/, '');
      return serveStatic(req, res, '/images/' + asset);
    }

    if (pathname === '/api/index' && searchParams.has('_route')) {
      pathname = '/api/' + searchParams.get('_route').replace(/^\/+/, '');
      searchParams = new URLSearchParams(searchParams);
      searchParams.delete('_route');
    }

    if (pathname.startsWith('/api/')) {
      const origin = req.headers.origin;
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const requestOrigin = `${forwardedProto || 'http'}://${req.headers.host}`;
      const sameOrigin = origin === requestOrigin;
      if (origin && !sameOrigin && !ALLOWED_ORIGINS.has(origin)) {
        return send(res, 403, { error: 'Frontend origin is not allowed.' });
      }
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }
      await connectStorage();
      const release = await storage.acquireRequestLock();
      try {
        await reloadDatabase();
        return await api(req, res, pathname, searchParams);
      } finally {
        await release();
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SEC); return res.end('Method not allowed'); }
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'Server error. Please try again.' : e.message });
  }
}

const server = http.createServer(handleRequest);

async function start() {
  await connectStorage();
  const release = await storage.acquireRequestLock();
  try { await reloadDatabase(); } finally { await release(); }
  server.listen(PORT, () => {
    console.log(`\n  Neuro Care Test running  ->  http://localhost:${PORT}`);
    console.log('  Admin panel is served separately; configure its frontend URL in ADMIN_FRONTEND_URL.');
    console.log(`  MongoDB database          ->  ${storage.database.databaseName}\n`);
  });
}

async function shutdown() {
  server.close(async () => {
    if (storage) await storage.close();
    process.exit(0);
  });
}

if (require.main === module) {
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    start().catch(error => {
      console.error('Unable to start Neuro Care Test:', error.message);
      process.exitCode = 1;
    });
}

module.exports = handleRequest;
