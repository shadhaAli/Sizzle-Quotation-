/* Sizzle Quotation System - server
   Run:  npm install   then   npm start   ->  http://localhost:3000            */
const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { computeTotals, arabicIsStale, billPayments } = require('./public/js/calc.js');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

/* ---------------- passwords ---------------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(String(pw), salt, 64).toString('hex');
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(pw), salt, 64);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

/* ---------------- database (data/db.json) ---------------- */
const DEFAULT_TERMS = [
  'All prices are in Omani Rials (OMR).',
  '50% advance payment is required on approval; the balance is due on completion and handover.',
  'Any work outside the scope of this quotation will be quoted separately.',
  'The timeline starts after the advance payment and final design approval are received.'
];

const DEFAULT_BILL_TERMS = [
  'All amounts are in Omani Rials (OMR).',
  'The remaining payment must be paid by the due date shown on this bill.',
  'The work is handed over after the full payment is received.'
];

function saveDb(d) {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function loadDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const fresh = {
      users: [
        { id: 1, username: 'admin', name: 'Administrator', role: 'admin', password: hashPassword('admin123') },
        { id: 2, username: 'accountant', name: 'Accountant', role: 'accountant', password: hashPassword('account123') }
      ],
      settings: {
        prefix: 'QTN-SZL-QTN',
        nextNumber: 13,
        validityDays: 30,
        vatPercent: 0,
        decimals: 2,
        defaultTerms: DEFAULT_TERMS
      },
      quotations: [],
      history: [],
      counters: { user: 3, quotation: 1, history: 1 }
    };
    saveDb(fresh);
    console.log('Created data/db.json with default users (admin/admin123, accountant/account123)');
    return fresh;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

/* adds the bill fields to databases made before bills existed */
function migrate(d) {
  d.bills = d.bills || [];
  d.counters.bill = d.counters.bill || 1;
  const s = d.settings;
  if (s.billPrefix == null) s.billPrefix = 'INV-SZL-';
  if (s.billNextNumber == null) s.billNextNumber = 1;
  if (s.billDueDays == null) s.billDueDays = 30;
  if (!Array.isArray(s.billDefaultTerms)) s.billDefaultTerms = DEFAULT_BILL_TERMS;
  return d;
}

const db = migrate(loadDb());
const save = () => saveDb(db);

/* history log: every entry gets the next number (never resets) */
function log(req, action, q, details) {
  const u = req.session.user;
  db.history.unshift({
    id: db.counters.history++,
    at: new Date().toISOString(),
    user: u.name,
    role: u.role,
    action,
    kind: q && q.kind === 'bill' ? 'bill' : 'quotation',
    quotationId: q ? q.id : null,
    quotationNo: q ? q.number : '',
    customer: q ? q.customer.name : '',
    project: q ? q.project : '',
    details: details || '',
    done: false
  });
}

/* ---------------- app ---------------- */
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret-' + crypto.randomBytes(8).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 10 }
}));
app.use(express.static(path.join(__dirname, 'public')));

function auth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}
function adminOnly(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).json({ error: 'Only the admin can do this.' });
  next();
}
function findQ(req, res) {
  const q = db.quotations.find(x => x.id === Number(req.params.id));
  if (!q) { res.status(404).json({ error: 'Quotation not found.' }); return null; }
  return q;
}
const isLocked = q => q.status === 'approved' || q.status === 'cancelled';

/* ---------------- auth routes ---------------- */
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = db.users.find(x => x.username.toLowerCase() === String(username || '').toLowerCase().trim());
  if (!u || !checkPassword(password, u.password)) return res.status(400).json({ error: 'Wrong username or password.' });
  req.session.user = { id: u.id, username: u.username, name: u.name, role: u.role };
  res.json(req.session.user);
});
app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', auth, (req, res) => res.json(req.session.user));

/* ---------------- settings ---------------- */
const LOGO_EN = path.join(__dirname, 'public', 'images', 'sizzle.png');
const LOGO_AR = path.join(__dirname, 'public', 'images', 'سيزل.png');
app.get('/api/settings', auth, (req, res) => res.json({ ...db.settings, hasLogoEn: fs.existsSync(LOGO_EN), hasLogoAr: fs.existsSync(LOGO_AR) }));
app.put('/api/settings', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  const s = db.settings;
  if (b.prefix != null) s.prefix = String(b.prefix).slice(0, 30);
  if (b.nextNumber != null) s.nextNumber = Math.max(1, parseInt(b.nextNumber) || 1);
  if (b.validityDays != null) s.validityDays = Math.max(1, parseInt(b.validityDays) || 30);
  if (b.vatPercent != null) s.vatPercent = Math.min(100, Math.max(0, Number(b.vatPercent) || 0));
  if (b.decimals != null) s.decimals = [0, 1, 2, 3].includes(Number(b.decimals)) ? Number(b.decimals) : 2;
  if (Array.isArray(b.defaultTerms)) s.defaultTerms = b.defaultTerms.map(t => String(t).slice(0, 1000)).filter(t => t.trim());
  if (b.billPrefix != null) s.billPrefix = String(b.billPrefix).slice(0, 30);
  if (b.billNextNumber != null) s.billNextNumber = Math.max(1, parseInt(b.billNextNumber) || 1);
  if (b.billDueDays != null) s.billDueDays = Math.max(0, parseInt(b.billDueDays) || 0);
  if (Array.isArray(b.billDefaultTerms)) s.billDefaultTerms = b.billDefaultTerms.map(t => String(t).slice(0, 1000)).filter(t => t.trim());
  log(req, 'Settings changed', null, '');
  save();
  res.json(s);
});

/* ---------------- quotations ---------------- */
function cleanQuotation(b) {
  const str = (v, max) => String(v == null ? '' : v).slice(0, max || 2000);
  let columns = Array.isArray(b.columns) ? b.columns.map(c => ({
    id: str(c.id, 40).replace(/[^\w-]/g, '') || 'c' + crypto.randomBytes(3).toString('hex'),
    title: str(c.title, 120),
    type: c.type === 'amount' ? 'amount' : 'text'
  })) : [];
  const amount = columns.find(c => c.type === 'amount') || { id: 'amt', title: 'Amount (OMR)', type: 'amount' };
  columns = columns.filter(c => c.type === 'text').slice(0, 10);
  if (!columns.length) columns.push({ id: 'c1', title: 'Service Description', type: 'text' });
  columns.push(amount);
  const ids = columns.map(c => c.id);
  const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 300).map(r => {
    const o = {};
    ids.forEach(id => {
      if (id === amount.id) o[id] = (r[id] === '' || r[id] == null) ? '' : (Number(r[id]) || 0);
      else o[id] = str(r[id]);
    });
    return o;
  });
  const cust = b.customer || {};
  return {
    date: str(b.date, 10),
    validUntil: str(b.validUntil, 10),
    customer: { name: str(cust.name, 200).trim(), location: str(cust.location, 200).trim() },
    project: str(b.project, 200).trim(),
    department: ['concept', 'creative'].includes(b.department) ? b.department : '',
    columns,
    rows,
    discount: Math.max(0, Number(b.discount) || 0),
    vatPercent: Math.min(100, Math.max(0, Number(b.vatPercent) || 0)),
    terms: (Array.isArray(b.terms) ? b.terms : []).map(t => str(t, 1000)).filter(t => t.trim()).slice(0, 60)
  };
}

function nextQuotationNumber() {
  const s = db.settings;
  let number;
  do {
    number = s.prefix + String(s.nextNumber).padStart(3, '0');
    s.nextNumber++;
  } while (db.quotations.some(q => q.number === number));
  return number;
}

function summary(q) {
  return {
    id: q.id, number: q.number, date: q.date, validUntil: q.validUntil,
    customerName: q.customer.name, project: q.project,
    total: q.totals.total, status: q.status,
    archived: q.archived, archivedAt: q.archivedAt,
    arabicReady: !!q.ar && !arabicIsStale(q),
    billId: (db.bills.find(b => b.quotationId === q.id) || {}).id || null,
    createdBy: q.createdBy, createdAt: q.createdAt, updatedAt: q.updatedAt, updatedBy: q.updatedBy
  };
}

app.get('/api/quotations', auth, (req, res) => {
  const archived = req.query.archived === '1';
  res.json(db.quotations.filter(q => !!q.archived === archived).map(summary).sort((a, b) => b.id - a.id));
});

app.get('/api/quotations/:id', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  res.json({ ...q, arabicReady: !!q.ar && !arabicIsStale(q) });
});

app.post('/api/quotations', auth, (req, res) => {
  const data = cleanQuotation(req.body || {});
  if (!data.customer.name || !data.project) return res.status(400).json({ error: 'Customer name and project name are required.' });
  const now = new Date().toISOString();
  const q = {
    id: db.counters.quotation++,
    number: nextQuotationNumber(),
    ...data,
    status: 'draft', archived: false, archivedAt: null, ar: null,
    createdAt: now, createdBy: req.session.user.name, updatedAt: now, updatedBy: req.session.user.name
  };
  q.totals = computeTotals(q);
  db.quotations.push(q);
  log(req, 'Created', q, 'Total ' + q.totals.total + ' OMR');
  save();
  res.json(q);
});

app.put('/api/quotations/:id', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  if (isLocked(q)) return res.status(409).json({ error: 'This quotation is ' + q.status + ' and locked. The admin can reopen it.' });
  const data = cleanQuotation(req.body || {});
  if (!data.customer.name || !data.project) return res.status(400).json({ error: 'Customer name and project name are required.' });
  const oldTotal = q.totals.total;
  Object.assign(q, data);
  q.totals = computeTotals(q);
  q.updatedAt = new Date().toISOString();
  q.updatedBy = req.session.user.name;
  log(req, 'Edited', q, oldTotal !== q.totals.total ? 'Total ' + oldTotal + ' → ' + q.totals.total + ' OMR' : '');
  save();
  res.json(q);
});

app.post('/api/quotations/:id/submit', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  if (q.status === 'draft') {
    q.status = 'submitted';
    q.updatedAt = new Date().toISOString();
    log(req, 'Submitted', q, '');
    save();
  }
  res.json(q);
});

app.post('/api/quotations/:id/status', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  const status = String((req.body || {}).status);
  const note = String((req.body || {}).note || '').slice(0, 500);
  if (!['submitted', 'approved', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Unknown status.' });
  if (isLocked(q) && status === 'submitted' && req.session.user.role !== 'admin')
    return res.status(403).json({ error: 'Only the admin can reopen an approved or cancelled quotation.' });
  const old = q.status;
  q.status = status;
  q.statusNote = note;
  q.statusAt = new Date().toISOString();
  q.statusBy = req.session.user.name;
  const action = status === 'approved' ? 'Approved' : status === 'cancelled' ? 'Cancelled' : 'Reopened';
  log(req, action, q, (old !== status ? old + ' → ' + status : '') + (note ? ' | ' + note : ''));
  save();
  res.json(q);
});

app.put('/api/quotations/:id/arabic', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  if (isLocked(q) && q.ar && !arabicIsStale(q)) return res.status(409).json({ error: 'This quotation is locked. The admin can reopen it.' });
  const b = req.body || {};
  const clean = obj => {
    const out = {};
    Object.keys(obj || {}).slice(0, 5000).forEach(k => { out[String(k).slice(0, 80)] = String(obj[k] == null ? '' : obj[k]).slice(0, 2000); });
    return out;
  };
  q.ar = { map: clean(b.map), source: clean(b.source), updatedAt: new Date().toISOString(), updatedBy: req.session.user.name };
  log(req, 'Arabic version saved', q, '');
  save();
  res.json({ ...q, arabicReady: !arabicIsStale(q) });
});

/* ---------------- PDF (headless Chrome = correct Arabic text) ---------------- */
let browserPromise = null;
function getBrowser() {
  if (!browserPromise) {
    const puppeteer = require('puppeteer');
    browserPromise = puppeteer.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--no-sandbox', '--font-render-hinting=none']
    }).catch(e => { browserPromise = null; throw e; });
  }
  return browserPromise;
}
const QUOTE_CSS = path.join(__dirname, 'public', 'css', 'quote.css');

app.post('/api/quotations/:id/pdf', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  sendPdf(req, res, q);
});

/* turns the rendered quotation / bill HTML into an A4 PDF */
async function sendPdf(req, res, q) {
  const { html, lang } = req.body || {};
  if (!html || typeof html !== 'string') return res.status(400).json({ error: 'Nothing to print.' });
  let page;
  try {
    page = await (await getBrowser()).newPage();
    await page.setJavaScriptEnabled(false);
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <base href="http://localhost:${PORT}/">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;500;700&family=Noto+Sans+Arabic:wght@400;500;700&display=block">
      <style>${fs.readFileSync(QUOTE_CSS, 'utf8')}
        @page { size: A4; margin: 0; }
        html, body { margin: 0; background: ${({ concept: '#f5e6dc', creative: '#ece5ee' })[q.department] || '#f1e8dc'}; }
        .q-page { min-height: 296mm; }
      </style></head><body>${html}</body></html>`;
    await page.setContent(doc, { waitUntil: 'networkidle0', timeout: 15000 }).catch(() => {}); // offline: continue with system fonts
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    const name = (q.number + '_' + q.customer.name).replace(/[^\w\u0600-\u06FF-]+/g, '-') + (lang === 'en' ? '_EN' : '_AR') + '.pdf';
    log(req, 'Downloaded PDF', q, lang === 'en' ? 'English' : 'Arabic');
    save();
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(name) });
    res.send(Buffer.from(pdf));
  } catch (e) {
    console.error('PDF error:', e.message);
    res.status(500).json({ error: 'Could not create the PDF: ' + e.message });
  } finally {
    if (page) page.close().catch(() => {});
  }
}

app.post('/api/quotations/:id/archive', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  const archived = !!(req.body || {}).archived;
  q.archived = archived;
  q.archivedAt = archived ? new Date().toISOString() : null;
  log(req, archived ? 'Archived' : 'Restored from archive', q, '');
  save();
  res.json(q);
});

app.post('/api/quotations/:id/duplicate', auth, (req, res) => {
  const src = findQ(req, res); if (!src) return;
  const now = new Date().toISOString();
  const copy = JSON.parse(JSON.stringify(src));
  Object.assign(copy, {
    id: db.counters.quotation++, number: nextQuotationNumber(),
    status: 'draft', statusNote: '', archived: false, archivedAt: null,
    createdAt: now, createdBy: req.session.user.name, updatedAt: now, updatedBy: req.session.user.name
  });
  db.quotations.push(copy);
  log(req, 'Created (copy of ' + src.number + ')', copy, '');
  save();
  res.json(copy);
});

app.delete('/api/quotations/:id', auth, adminOnly, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  db.quotations = db.quotations.filter(x => x.id !== q.id);
  log(req, 'Deleted', q, '');
  save();
  res.json({ ok: true });
});

/* ---------------- history ---------------- */
app.get('/api/history', auth, (req, res) => {
  let list = db.history;
  if (req.query.quotationId) list = list.filter(h => h.quotationId === Number(req.query.quotationId));
  res.json(list);
});

/* tick / untick "done" next to a history entry */
app.put('/api/history/:id/done', auth, (req, res) => {
  const h = db.history.find(x => x.id === Number(req.params.id));
  if (!h) return res.status(404).json({ error: 'History entry not found.' });
  h.done = !!(req.body || {}).done;
  h.doneBy = h.done ? req.session.user.name : '';
  h.doneAt = h.done ? new Date().toISOString() : null;
  save();
  res.json(h);
});

/* ---------------- bills (made from approved quotations) ---------------- */
function findBill(req, res) {
  const b = db.bills.find(x => x.id === Number(req.params.id));
  if (!b) { res.status(404).json({ error: 'Bill not found.' }); return null; }
  return b;
}
function nextBillNumber() {
  const s = db.settings;
  let number;
  do {
    number = s.billPrefix + String(s.billNextNumber).padStart(3, '0');
    s.billNextNumber++;
  } while (db.bills.some(b => b.number === number));
  return number;
}
const todayStr = () => new Date().toISOString().slice(0, 10);
const plusDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(n || 0)); return d.toISOString().slice(0, 10); };
function billSummary(b) {
  const pay = billPayments(b);
  return {
    id: b.id, number: b.number, quotationId: b.quotationId, quotationNumber: b.quotationNumber,
    date: b.date, dueDate: b.dueDate, customerName: b.customer.name, project: b.project,
    total: pay.total, advance: pay.advance, remaining: pay.remaining,
    arabicReady: !!b.ar && !arabicIsStale(b),
    updatedAt: b.updatedAt, updatedBy: b.updatedBy
  };
}

/* Convert an APPROVED quotation to a bill (one bill per quotation) */
app.post('/api/quotations/:id/bill', auth, (req, res) => {
  const q = findQ(req, res); if (!q) return;
  if (q.status !== 'approved') return res.status(400).json({ error: 'Only an approved quotation can be converted to a bill.' });
  const existing = db.bills.find(b => b.quotationId === q.id);
  if (existing) return res.json(existing);
  const now = new Date().toISOString();
  const date = todayStr();
  const copy = JSON.parse(JSON.stringify(q));
  const total = computeTotals(q).total;
  const b = {
    kind: 'bill',
    id: db.counters.bill++,
    number: nextBillNumber(),
    quotationId: q.id,
    quotationNumber: q.number,
    date,
    dueDate: plusDays(date, db.settings.billDueDays),
    customer: copy.customer, project: copy.project, department: copy.department || '',
    columns: copy.columns, rows: copy.rows, discount: copy.discount, vatPercent: copy.vatPercent,
    advance: Math.round(total * 0.5 * 1000) / 1000,
    terms: (db.settings.billDefaultTerms || []).slice(),
    ar: copy.ar || null,
    createdAt: now, createdBy: req.session.user.name, updatedAt: now, updatedBy: req.session.user.name
  };
  b.totals = computeTotals(b);
  db.bills.push(b);
  log(req, 'Converted to bill ' + b.number, q, '');
  log(req, 'Bill created', b, 'From ' + q.number + ' | Total ' + b.totals.total + ' OMR');
  save();
  res.json(b);
});

app.get('/api/bills', auth, (req, res) => res.json(db.bills.map(billSummary).sort((a, b) => b.id - a.id)));

app.get('/api/bills/:id', auth, (req, res) => {
  const b = findBill(req, res); if (!b) return;
  res.json({ ...b, arabicReady: !!b.ar && !arabicIsStale(b) });
});

app.put('/api/bills/:id', auth, (req, res) => {
  const b = findBill(req, res); if (!b) return;
  const body = req.body || {};
  const data = cleanQuotation(body);
  if (!data.customer.name || !data.project) return res.status(400).json({ error: 'Customer name and project name are required.' });
  delete data.validUntil;
  Object.assign(b, data);
  b.dueDate = String(body.dueDate || '').slice(0, 10);
  b.advance = Math.max(0, Number(body.advance) || 0);
  b.totals = computeTotals(b);
  b.updatedAt = new Date().toISOString();
  b.updatedBy = req.session.user.name;
  const pay = billPayments(b);
  log(req, 'Bill edited', b, 'Total ' + pay.total + ' | Advance ' + pay.advance + ' | Remaining ' + pay.remaining + ' OMR');
  save();
  res.json(b);
});

app.put('/api/bills/:id/arabic', auth, (req, res) => {
  const b = findBill(req, res); if (!b) return;
  const body = req.body || {};
  const clean = obj => {
    const out = {};
    Object.keys(obj || {}).slice(0, 5000).forEach(k => { out[String(k).slice(0, 80)] = String(obj[k] == null ? '' : obj[k]).slice(0, 2000); });
    return out;
  };
  b.ar = { map: clean(body.map), source: clean(body.source), updatedAt: new Date().toISOString(), updatedBy: req.session.user.name };
  log(req, 'Arabic version saved', b, '');
  save();
  res.json({ ...b, arabicReady: !arabicIsStale(b) });
});

app.post('/api/bills/:id/pdf', auth, (req, res) => {
  const b = findBill(req, res); if (!b) return;
  sendPdf(req, res, b);
});

app.delete('/api/bills/:id', auth, adminOnly, (req, res) => {
  const b = findBill(req, res); if (!b) return;
  db.bills = db.bills.filter(x => x.id !== b.id);
  log(req, 'Bill deleted', b, '');
  save();
  res.json({ ok: true });
});

/* ---------------- users (admin) ---------------- */
const publicUser = u => ({ id: u.id, username: u.username, name: u.name, role: u.role });
app.get('/api/users', auth, adminOnly, (req, res) => res.json(db.users.map(publicUser)));
app.post('/api/users', auth, adminOnly, (req, res) => {
  const { username, name, role, password } = req.body || {};
  const un = String(username || '').trim();
  if (!un || !password || String(password).length < 6) return res.status(400).json({ error: 'Username and a password of at least 6 characters are required.' });
  if (db.users.some(u => u.username.toLowerCase() === un.toLowerCase())) return res.status(400).json({ error: 'This username already exists.' });
  const u = { id: db.counters.user++, username: un, name: String(name || un).trim(), role: role === 'admin' ? 'admin' : 'accountant', password: hashPassword(password) };
  db.users.push(u);
  log(req, 'User added', null, u.username + ' (' + u.role + ')');
  save();
  res.json(publicUser(u));
});
app.put('/api/users/:id', auth, adminOnly, (req, res) => {
  const u = db.users.find(x => x.id === Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const { name, role, password } = req.body || {};
  if (name) u.name = String(name).trim();
  if (role && u.id !== req.session.user.id) u.role = role === 'admin' ? 'admin' : 'accountant';
  if (password) {
    if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    u.password = hashPassword(password);
  }
  log(req, 'User updated', null, u.username + (password ? ' (password changed)' : ''));
  save();
  res.json(publicUser(u));
});
app.delete('/api/users/:id', auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.session.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
  const u = db.users.find(x => x.id === id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  db.users = db.users.filter(x => x.id !== id);
  log(req, 'User deleted', null, u.username);
  save();
  res.json({ ok: true });
});

/* ---------------- English → Arabic translation ----------------
   Uses Google's free web endpoint (no key). For heavy/official use,
   replace translateOne() with the paid Google Cloud Translation API. */
async function translateOne(text) {
  const t = String(text || '');
  if (!t.trim()) return '';
  if (/^[\d\s.,:;\-\/()%+#&]+$/.test(t)) return t; // numbers only
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=' + encodeURIComponent(t);
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const data = await r.json();
  return (data[0] || []).map(p => p[0]).join('');
}

app.post('/api/translate', auth, async (req, res) => {
  const texts = Array.isArray((req.body || {}).texts) ? req.body.texts.slice(0, 1000) : [];
  const out = new Array(texts.length).fill('');
  let failed = 0;
  for (let i = 0; i < texts.length; i += 5) {
    await Promise.all(texts.slice(i, i + 5).map(async (t, j) => {
      try { out[i + j] = await translateOne(t); } catch (e) { failed++; }
    }));
  }
  res.json({ translations: out, failed });
});

app.listen(PORT, () => console.log('Sizzle Quotations running at http://localhost:' + PORT));