/* Common helpers used by every page */
const API = {
  async req(method, url, body) {
    const opt = { method, credentials: 'same-origin', headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(url, opt);
    let data = null;
    try { data = await r.json(); } catch (e) { /* no body */ }
    if (r.status === 401 && !location.pathname.endsWith('login.html')) { location.href = 'login.html'; throw new Error('Please log in.'); }
    if (!r.ok) throw new Error((data && data.error) || 'Request failed (' + r.status + ')');
    return data;
  },
  get(u) { return this.req('GET', u); },
  post(u, b) { return this.req('POST', u, b || {}); },
  put(u, b) { return this.req('PUT', u, b || {}); },
  del(u) { return this.req('DELETE', u); }
};

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const param = name => new URLSearchParams(location.search).get(name);

function toast(msg, isError) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.className = 'show' + (isError ? ' err' : '');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = ''; }, isError ? 5000 : 2500);
}

const STATUS_LABEL = { draft: 'Draft', submitted: 'Pending', approved: 'Approved', cancelled: 'Cancelled' };
const statusBadge = s => `<span class="badge badge-${esc(s)}">${STATUS_LABEL[s] || esc(s)}</span>`;

function fmtDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + Number(n || 0));
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/* Loads the logged-in user + settings and draws the top bar */
async function initPage(active) {
  const me = await API.get('/api/me');
  const settings = await API.get('/api/settings');
  const nav = document.getElementById('nav');
  if (nav) {
    nav.className = 'nav';
    nav.innerHTML = `
      <a href="index.html" class="brand"><img src="images/sizzle.png" alt="SIZZLE" onerror="this.replaceWith('SIZZLE')"></a>
      <a href="index.html" class="${active === 'quotes' ? 'active' : ''}">Quotations</a>
      <a href="bills.html" class="${active === 'bills' ? 'active' : ''}">Bills</a>
      <a href="editor.html" class="${active === 'new' ? 'active' : ''}">New quotation</a>
      <a href="history.html" class="${active === 'history' ? 'active' : ''}">History</a>
      ${me.role === 'admin' ? `<a href="admin.html" class="${active === 'admin' ? 'active' : ''}">Users & settings</a>` : ''}
      <span class="spacer"></span>
      <span class="who">${esc(me.name)} (${me.role === 'admin' ? 'Admin' : 'Accountant'})</span>
      <button class="btn btn-sm" id="logoutBtn">Log out</button>`;
    $('#logoutBtn').onclick = async () => { await API.post('/api/logout'); location.href = 'login.html'; };
  }
  return { me, settings };
}