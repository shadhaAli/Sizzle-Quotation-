/* Arabic version: auto-translate, review, save, download PDF
   Works for quotations (arabic.html?id=ID) and bills (arabic.html?bill=ID) */
let ME, SETTINGS, Q, MAP = {}, SOURCE = {}, ITEMS = [], DIRTY = false, CAN_EDIT = true;
const BILL_ID = param('bill');
const IS_BILL = !!BILL_ID;
const BASE = IS_BILL ? '/api/bills/' : '/api/quotations/';

const isLocked = () => !IS_BILL && (Q.status === 'approved' || Q.status === 'cancelled');

function fieldName(key) {
  if (key === 'customerName') return 'Customer name';
  if (key === 'customerLocation') return 'Customer location';
  if (key === 'project') return 'Project name';
  if (key.startsWith('col.')) return 'Column title';
  if (key.startsWith('term.')) return 'Term ' + (+key.split('.')[1] + 1);
  if (key.startsWith('row.')) {
    const [, i, cid] = key.split('.');
    const col = Q.columns.find(c => c.id === cid);
    return 'Row ' + (+i + 1) + ' – ' + (col ? col.title : '');
  }
  return key;
}

async function translate(items) {
  if (!items.length) return 0;
  $('#banner').innerHTML = `<div class="banner banner-info">Translating ${items.length} text(s) to Arabic…</div>`;
  const res = await API.post('/api/translate', { texts: items.map(i => i.en) });
  items.forEach((it, n) => {
    const ar = res.translations[n];
    if (ar) { MAP[it.key] = ar; SOURCE[it.key] = it.en; }
  });
  DIRTY = true;
  return res.failed;
}

function renderBanner(failed) {
  const empty = ITEMS.filter(it => !String(MAP[it.key] || '').trim()).length;
  let html = '';
  if (failed) html += `<div class="banner banner-warn">${failed} text(s) could not be translated automatically (no internet or the translator is busy). Type the Arabic yourself or press “Translate all again”.</div>`;
  if (empty) html += `<div class="banner banner-warn">${empty} field(s) have no Arabic yet. Empty fields will show in English in the PDF.</div>`;
  html += `<div class="banner banner-info">Machine translation: read every line before sending. The Arabic PDF is the official document.</div>`;
  if (isLocked()) html += `<div class="banner banner-warn">This quotation is ${STATUS_LABEL[Q.status]} and locked.</div>`;
  $('#banner').innerHTML = html;
}

function renderTable() {
  const fresh = new Set(ITEMS.filter(it => SOURCE[it.key] !== it.en).map(it => it.key));
  $('#trBody').innerHTML = ITEMS.map(it => `
    <tr>
      <td class="what">${esc(fieldName(it.key))}</td>
      <td class="en">${esc(it.en)}</td>
      <td><textarea dir="rtl" lang="ar" rows="${Math.min(5, Math.max(1, Math.ceil(it.en.length / 45)))}" data-key="${esc(it.key)}" ${CAN_EDIT ? '' : 'disabled'}
        style="${fresh.has(it.key) ? 'border-color:#d4a017' : ''}">${esc(MAP[it.key] || '')}</textarea></td>
    </tr>`).join('');
}

function renderHeader() {
  $('#title').textContent = 'Arabic version – ' + Q.number;
  $('#sub').innerHTML = `${IS_BILL ? 'Bill' : statusBadge(Q.status)} &nbsp; ${esc(Q.customer.name)} · ${esc(Q.project)} · Total ${Calc.fmtMoney(Calc.computeTotals(Q).total, SETTINGS.decimals)} OMR`;
  $('#topBtns').innerHTML = `
    ${isLocked() ? '' : `<a class="btn" href="editor.html?${IS_BILL ? 'bill' : 'id'}=${Q.id}">Back to edit</a>`}
    ${CAN_EDIT ? '<button class="btn" id="saveBtn">Save Arabic</button>' : ''}
    <button class="btn btn-primary" id="pdfAr">Download PDF (Arabic)</button>
    <button class="btn" id="pdfEn">Download PDF (English copy)</button>`;
  if ($('#saveBtn')) $('#saveBtn').onclick = () => saveArabic().then(ok => ok && toast('Arabic saved'));
  $('#pdfAr').onclick = e => download('ar', e.target);
  $('#pdfEn').onclick = e => download('en', e.target);
  $('#retranslate').style.display = CAN_EDIT ? '' : 'none';
}

function current() { return { ...Q, ar: { map: MAP } }; }

let pvTimer;
function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(updatePreview, 250); }
function updatePreview() {
  $('#previewInner').innerHTML = renderQuote(current(), SETTINGS, 'ar');
  fitPreview();
}
function fitPreview() {
  const wrap = $('#previewWrap'), doc = $('#previewInner').firstElementChild;
  if (!doc) return;
  const s = wrap.clientWidth / doc.offsetWidth;
  $('#previewInner').style.transform = `scale(${s})`;
  wrap.style.height = Math.ceil(doc.offsetHeight * s) + 'px';
}

async function saveArabic() {
  const map = {}, source = {};
  ITEMS.forEach(it => { map[it.key] = MAP[it.key] || ''; source[it.key] = SOURCE[it.key] || it.en; });
  try {
    Q = await API.put(BASE + Q.id + '/arabic', { map, source });
    DIRTY = false;
    return true;
  } catch (e) { toast(e.message, true); return false; }
}

async function download(lang, btn) {
  if (lang === 'ar') {
    const empty = ITEMS.filter(it => !String(MAP[it.key] || '').trim()).length;
    if (empty && !confirm(empty + ' field(s) have no Arabic and will appear in English. Download anyway?')) return;
    if (DIRTY && CAN_EDIT && !(await saveArabic())) return;
  }
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Preparing PDF…';
  try { await exportQuotePdf(lang === 'ar' ? current() : Q, SETTINGS, lang); toast('PDF downloaded'); }
  catch (e) { toast(e.message, true); }
  finally { btn.disabled = false; btn.textContent = label; }
}

(async function () {
  ({ me: ME, settings: SETTINGS } = await initPage(IS_BILL ? 'bills' : 'quotes'));
  const id = BILL_ID || param('id');
  if (!id) { location.href = 'index.html'; return; }
  try { Q = await API.get(BASE + id); } catch (e) { toast(e.message, true); return; }

  MAP = Object.assign({}, Q.ar && Q.ar.map);
  SOURCE = Object.assign({}, Q.ar && Q.ar.source);
  ITEMS = Calc.arabicItems(Q);
  CAN_EDIT = !(isLocked() && Q.ar && !Calc.arabicIsStale(Q));
  renderHeader();

  // translate only what is new or changed since the last Arabic save
  let failed = 0;
  const need = ITEMS.filter(it => SOURCE[it.key] !== it.en || !String(MAP[it.key] || '').trim());
  if (CAN_EDIT && need.length) {
    try { failed = await translate(need); }
    catch (e) { failed = need.length; }
    if (failed < need.length) await saveArabic();
  }
  renderBanner(failed); renderTable(); updatePreview();

  $('#trBody').addEventListener('input', e => {
    const k = e.target.dataset.key; if (!k) return;
    MAP[k] = e.target.value;
    SOURCE[k] = ITEMS.find(it => it.key === k).en;
    e.target.style.borderColor = '';
    DIRTY = true; schedulePreview();
  });
  $('#retranslate').onclick = async () => {
    if (!confirm('Translate everything again? Your manual Arabic corrections will be replaced.')) return;
    let f = 0;
    try { f = await translate(ITEMS); } catch (e) { f = ITEMS.length; }
    renderBanner(f); renderTable(); updatePreview();
  };
  window.addEventListener('resize', fitPreview);
  if (document.fonts) document.fonts.ready.then(fitPreview);
  window.addEventListener('beforeunload', e => { if (DIRTY) { e.preventDefault(); e.returnValue = ''; } });
})();