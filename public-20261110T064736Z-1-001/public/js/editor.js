/* Create / edit a quotation (English) in 3 steps:
   1 Items  →  2 Terms & conditions  →  3 Thank you
   NOTHING is saved until the user presses "Save & finish" on step 2.
   The same page edits a BILL when opened as editor.html?bill=ID */
let ME, SETTINGS, Q, DIRTY = false, STEP = 1;
const BILL_ID = param('bill');
const IS_BILL = !!BILL_ID;

const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const emptyRow = () => { const r = {}; Q.columns.forEach(c => r[c.id] = ''); return r; };
const isLocked = () => !IS_BILL && (Q.status === 'approved' || Q.status === 'cancelled');

function blankQuotation() {
  const date = todayIso();
  Q = {
    id: null, number: '', date, validUntil: addDays(date, SETTINGS.validityDays),
    customer: { name: '', location: 'Muscat, Oman' }, project: '', department: '',
    columns: [
      { id: 'c1', title: 'Service Description', type: 'text' },
      { id: 'c2', title: 'Deliverables', type: 'text' },
      { id: 'amt', title: 'Amount (OMR)', type: 'amount' }
    ],
    rows: [], discount: 0, vatPercent: SETTINGS.vatPercent || 0,
    terms: (SETTINGS.defaultTerms || []).slice(), status: 'draft'
  };
  for (let i = 0; i < 3; i++) Q.rows.push(emptyRow());
  return Q;
}

function markDirty() { DIRTY = true; schedulePreview(); }

/* ---------- steps ---------- */
function showStep(n) {
  STEP = n;
  [1, 2, 3].forEach(i => { $('#step' + i).hidden = i !== n; });
  $('#nav1').hidden = n !== 1;
  $('#nav2').hidden = n !== 2;
  $$('#stepsBar li').forEach(li => {
    const s = +li.dataset.step;
    li.classList.toggle('active', s === n);
    li.classList.toggle('done', s < n);
  });
  $('#next2').innerHTML = isLocked() ? 'Next →' : 'Save &amp; finish →';
  window.scrollTo(0, 0);
  updatePreview();
}

function validateStep1() {
  if (!Q.department) { toast('Choose Concept Creation or Creative Department.', true); return false; }
  if (IS_BILL && !Q.dueDate) { toast('Enter the due date.', true); $('#dueDate').focus(); return false; }
  if (!Q.customer.name.trim()) { toast('Enter the customer name.', true); $('#custName').focus(); return false; }
  if (!Q.project.trim()) { toast('Enter the project name.', true); $('#project').focus(); return false; }
  const acol = Calc.amountColumn(Q);
  if (!Q.rows.some(r => String(r[acol.id] == null ? '' : r[acol.id]).trim() !== '')) {
    toast('Enter at least one amount.', true); return false;
  }
  return true;
}

function renderThanks(justSaved) {
  const C = COMPANY.en;
  const total = Calc.fmtMoney(Calc.computeTotals(Q).total, SETTINGS.decimals);
  $('#thanksBox').innerHTML = `
    <h2 style="font-size:24px">${C.thanksTitle}</h2>
    <p style="max-width:560px;margin:0 auto 18px">${C.thanks}</p>
    ${justSaved
      ? `<div class="banner banner-ok">Quotation <b>${esc(Q.number)}</b> for ${esc(Q.customer.name)} – ${esc(Q.project)} is saved. Total: <b>${total} OMR</b>.</div>`
      : `<div class="banner banner-info">Quotation <b>${esc(Q.number)}</b> – total <b>${total} OMR</b>.</div>`}`;
  $('#toArabic').href = IS_BILL ? 'arabic.html?bill=' + Q.id : 'arabic.html?id=' + Q.id;
  $('#editAgain').hidden = isLocked();
}

async function finish(btn) {
  if (isLocked()) { renderThanks(false); showStep(3); return; }   // view only, nothing to save
  if (!validateStep1()) { showStep(1); return; }
  btn.disabled = true;
  try {
    if (IS_BILL) {
      Q = await API.put('/api/bills/' + Q.id, payload());
    } else {
      const saved = Q.id ? await API.put('/api/quotations/' + Q.id, payload()) : await API.post('/api/quotations', payload());
      Q = await API.post('/api/quotations/' + saved.id + '/submit');
    }
    DIRTY = false;
    history.replaceState(null, '', IS_BILL ? 'editor.html?bill=' + Q.id : 'editor.html?id=' + Q.id);
    renderHeader();
    $('#number').value = Q.number;
    renderThanks(true);
    showStep(3);
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- header / status ---------- */
function renderHeader() {
  if (IS_BILL) {
    $('#title').textContent = 'Bill ' + Q.number;
    $('#sub').innerHTML = `From quotation <b>${esc(Q.quotationNumber)}</b> &nbsp; Created by ${esc(Q.createdBy)} on ${fmtDateTime(Q.createdAt)} · Last update ${fmtDateTime(Q.updatedAt)} by ${esc(Q.updatedBy)}`;
    $('#topBtns').innerHTML = `<a class="btn" href="arabic.html?bill=${Q.id}">Arabic version &amp; PDF</a>`;
    $('#banner').innerHTML = '';
    $('#formFs').disabled = false;
    return;
  }
  $('#title').textContent = Q.id ? 'Quotation ' + Q.number : 'New quotation';
  $('#sub').innerHTML = Q.id
    ? `${statusBadge(Q.status)} &nbsp; Created by ${esc(Q.createdBy)} on ${fmtDateTime(Q.createdAt)} · Last update ${fmtDateTime(Q.updatedAt)} by ${esc(Q.updatedBy)}`
    : 'Not saved yet. It is saved only when you press “Save & finish” on step 2.';
  const locked = isLocked();
  let b = '';
  if (Q.id && !locked) b += `<button class="btn btn-ok" id="approveBtn">Approve</button><button class="btn btn-bad" id="cancelBtn">Cancel</button>`;
  if (Q.id && locked) b += `<a class="btn btn-primary" href="arabic.html?id=${Q.id}">Arabic version &amp; PDF</a>`;
  if (Q.id && locked && ME.role === 'admin') b += `<button class="btn" id="reopenBtn">Reopen</button>`;
  $('#topBtns').innerHTML = b;
  if ($('#approveBtn')) $('#approveBtn').onclick = () => setStatus('approved');
  if ($('#cancelBtn')) $('#cancelBtn').onclick = () => setStatus('cancelled');
  if ($('#reopenBtn')) $('#reopenBtn').onclick = () => setStatus('submitted');

  $('#banner').innerHTML = locked
    ? `<div class="banner banner-warn">This quotation is <b>${STATUS_LABEL[Q.status]}</b>${Q.statusBy ? ' by ' + esc(Q.statusBy) + ' on ' + fmtDateTime(Q.statusAt) : ''}${Q.statusNote ? ' — ' + esc(Q.statusNote) : ''}. It is locked for editing${ME.role === 'admin' ? '; use Reopen to change it.' : '. Ask the admin to reopen it.'}</div>`
    : '';
  $('#formFs').disabled = locked;
}

/* ---------- basic fields ---------- */
function bindBasics() {
  $('#number').value = Q.number || '(given on save)';
  $('#date').value = Q.date; $('#validUntil').value = Q.validUntil;
  $('#custName').value = Q.customer.name; $('#custLoc').value = Q.customer.location;
  $('#project').value = Q.project;
  $('#discount').value = Q.discount || ''; $('#vatPercent').value = Q.vatPercent || '';
  $('#date').oninput = e => { Q.date = e.target.value; if (!IS_BILL) { Q.validUntil = addDays(Q.date, SETTINGS.validityDays); $('#validUntil').value = Q.validUntil; } markDirty(); };
  $('#validUntil').oninput = e => { Q.validUntil = e.target.value; markDirty(); };
  $('#custName').oninput = e => { Q.customer.name = e.target.value; markDirty(); };
  $('#custLoc').oninput = e => { Q.customer.location = e.target.value; markDirty(); };
  $('#project').oninput = e => { Q.project = e.target.value; markDirty(); };
  $('#discount').oninput = e => { Q.discount = e.target.value; updateTotals(); markDirty(); };
  $('#vatPercent').oninput = e => { Q.vatPercent = e.target.value; updateTotals(); markDirty(); };
  // bills: due date + advance / remaining payment (validity date is not used)
  $('#validWrap').hidden = IS_BILL;
  $('#payCard').hidden = !IS_BILL;
  if (IS_BILL) {
    $('#dueDate').value = Q.dueDate || '';
    $('#dueDate').oninput = e => { Q.dueDate = e.target.value; markDirty(); };
    $('#advance').oninput = e => { Q.advance = e.target.value; syncPayments('amount'); markDirty(); };
    $('#advancePct').oninput = () => { syncPayments('pct'); markDirty(); };
    syncPayments();
  }
  // department: only one box can be ticked; it changes the quotation colour
  $$('#deptChoice input').forEach(cb => {
    cb.checked = Q.department === cb.value;
    cb.closest('label').classList.toggle('on', cb.checked);
    cb.onchange = () => {
      Q.department = cb.checked ? cb.value : '';
      $$('#deptChoice input').forEach(o => {
        if (o !== cb) o.checked = false;
        o.closest('label').classList.toggle('on', o.checked);
      });
      markDirty();
    };
  });
}

/* ---------- items table ---------- */
function renderItems() {
  const tcols = Calc.textColumns(Q), acol = Calc.amountColumn(Q);
  $('#rowCount').value = Q.rows.length;
  $('#colCount').value = tcols.length;
  $('#items').innerHTML = `
    <thead><tr><th>No.</th>
      ${tcols.map(c => `<th><div class="col-head"><input data-coltitle="${c.id}" value="${esc(c.title)}" aria-label="Column title">
        ${tcols.length > 1 ? `<button type="button" class="btn btn-sm" data-delcol="${c.id}" title="Remove column">✕</button>` : ''}</div></th>`).join('')}
      <th><input data-coltitle="${acol.id}" value="${esc(acol.title)}" aria-label="Amount column title"></th><th></th></tr></thead>
    <tbody>${Q.rows.map((r, i) => `<tr>
      <td class="n">${i + 1}</td>
      ${tcols.map(c => `<td><textarea rows="2" data-r="${i}" data-c="${c.id}">${esc(r[c.id])}</textarea></td>`).join('')}
      <td class="amt"><input type="number" step="any" min="0" data-r="${i}" data-c="${acol.id}" value="${esc(r[acol.id])}" style="text-align:end"></td>
      <td class="ops">
        <button type="button" class="btn btn-sm" data-up="${i}" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn btn-sm" data-down="${i}" title="Move down" ${i === Q.rows.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn btn-sm" data-delrow="${i}" title="Remove row" ${Q.rows.length === 1 ? 'disabled' : ''}>✕</button>
      </td></tr>`).join('')}</tbody>`;
}

function resizeTable(nRows, nCols) {
  nRows = Math.max(1, Math.min(300, parseInt(nRows) || 1));
  nCols = Math.max(1, Math.min(10, parseInt(nCols) || 1));
  const tcols = Calc.textColumns(Q), acol = Calc.amountColumn(Q);
  const loseRows = Q.rows.slice(nRows).some(r => Q.columns.some(c => String(r[c.id] || '').trim()));
  const loseCols = tcols.slice(nCols).some(c => Q.rows.some(r => String(r[c.id] || '').trim()));
  if ((loseRows || loseCols) && !confirm('Some filled rows/columns will be removed. Continue?')) return;
  const cols = tcols.slice(0, nCols);
  while (cols.length < nCols) cols.push({ id: newId(), title: 'Column ' + (cols.length + 1), type: 'text' });
  Q.columns = cols.concat([acol]);
  Q.rows = Q.rows.slice(0, nRows).map(r => { const o = {}; Q.columns.forEach(c => o[c.id] = r[c.id] == null ? '' : r[c.id]); return o; });
  while (Q.rows.length < nRows) Q.rows.push(emptyRow());
  renderItems(); updateTotals(); markDirty();
}

function bindItems() {
  const tbl = $('#items');
  tbl.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.coltitle) { Q.columns.find(c => c.id === t.dataset.coltitle).title = t.value; }
    else if (t.dataset.r != null) { Q.rows[+t.dataset.r][t.dataset.c] = t.value; updateTotals(); }
    markDirty();
  });
  tbl.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.delrow != null) {
      const r = Q.rows[+d.delrow];
      if (Q.columns.some(c => String(r[c.id] || '').trim()) && !confirm('Remove row ' + (+d.delrow + 1) + '?')) return;
      Q.rows.splice(+d.delrow, 1);
    } else if (d.up != null) { const i = +d.up; [Q.rows[i - 1], Q.rows[i]] = [Q.rows[i], Q.rows[i - 1]]; }
    else if (d.down != null) { const i = +d.down; [Q.rows[i + 1], Q.rows[i]] = [Q.rows[i], Q.rows[i + 1]]; }
    else if (d.delcol) {
      const c = Q.columns.find(x => x.id === d.delcol);
      if (!confirm('Remove the column “' + c.title + '” and its contents?')) return;
      Q.columns = Q.columns.filter(x => x.id !== d.delcol);
      Q.rows.forEach(r => delete r[d.delcol]);
    } else return;
    renderItems(); updateTotals(); markDirty();
  });
  $('#addRow').onclick = () => { Q.rows.push(emptyRow()); renderItems(); markDirty(); };
  $('#addCol').onclick = () => {
    if (Calc.textColumns(Q).length >= 10) return toast('Maximum 10 text columns.', true);
    const c = { id: newId(), title: 'New column', type: 'text' };
    Q.columns.splice(Q.columns.length - 1, 0, c);
    Q.rows.forEach(r => r[c.id] = '');
    renderItems(); markDirty();
  };
  $('#applySize').onclick = () => resizeTable($('#rowCount').value, $('#colCount').value);
}

function updateTotals() {
  const t = Calc.computeTotals(Q), d = SETTINGS.decimals;
  $('#tSub').textContent = Calc.fmtMoney(t.subtotal, d);
  $('#tVat').textContent = Calc.fmtMoney(t.vat, d);
  $('#tTotal').textContent = Calc.fmtMoney(t.total, d) + ' OMR';
  if (IS_BILL) syncPayments();
}

/* bills: keeps advance amount, advance % and remaining payment in step */
function syncPayments(from) {
  const total = Calc.computeTotals(Q).total;
  if (from === 'pct') Q.advance = Math.round(total * Calc.num($('#advancePct').value) / 100 * 1000) / 1000;
  const p = Calc.billPayments(Q);
  if (from !== 'amount') $('#advance').value = Q.advance === '' || Q.advance == null ? '' : Q.advance;
  if (from !== 'pct') $('#advancePct').value = total ? Math.round(p.advance / total * 10000) / 100 : 0;
  $('#remaining').value = Calc.fmtMoney(p.remaining, SETTINGS.decimals);
}

/* ---------- terms ---------- */
function renderTerms() {
  $('#terms').innerHTML = Q.terms.length ? Q.terms.map((t, i) => `
    <div class="term-row"><span>${i + 1}.</span>
      <textarea rows="2" data-term="${i}">${esc(t)}</textarea>
      <button type="button" class="btn btn-sm" data-delterm="${i}" title="Remove term">✕</button></div>`).join('')
    : '<p class="tag">No terms yet. Add terms that fit this job, or load the default ones.</p>';
}
function bindTerms() {
  $('#terms').addEventListener('input', e => { if (e.target.dataset.term != null) { Q.terms[+e.target.dataset.term] = e.target.value; markDirty(); } });
  $('#terms').addEventListener('click', e => {
    const b = e.target.closest('[data-delterm]'); if (!b) return;
    Q.terms.splice(+b.dataset.delterm, 1); renderTerms(); markDirty();
  });
  $('#addTerm').onclick = () => { Q.terms.push(''); renderTerms(); markDirty(); const tas = $$('#terms textarea'); tas[tas.length - 1].focus(); };
  $('#loadTerms').onclick = () => {
    if (Q.terms.some(t => t.trim()) && !confirm('Replace the current terms with the default terms?')) return;
    Q.terms = ((IS_BILL ? SETTINGS.billDefaultTerms : SETTINGS.defaultTerms) || []).slice(); renderTerms(); markDirty();
  };
}

/* ---------- preview ---------- */
let pvTimer;
function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(updatePreview, 250); }
function updatePreview() {
  $('#previewCol h2').textContent = (IS_BILL ? 'Bill preview' : 'Preview') + ' (English) – page ' + STEP + ': ' + ['Items', 'Terms & conditions', 'Thank you'][STEP - 1];
  $('#previewInner').innerHTML = renderQuote(Q, SETTINGS, 'en', STEP);
  fitPreview();
}
function fitPreview() {
  const wrap = $('#previewWrap'), doc = $('#previewInner').firstElementChild;
  if (!doc || !wrap.clientWidth) return;
  const s = wrap.clientWidth / doc.offsetWidth;
  $('#previewInner').style.transform = `scale(${s})`;
  wrap.style.height = Math.ceil(doc.offsetHeight * s) + 'px';
}

/* ---------- save data / status ---------- */
function payload() {
  return {
    date: Q.date, validUntil: Q.validUntil, customer: Q.customer, project: Q.project, department: Q.department,
    columns: Q.columns, rows: Q.rows, discount: Q.discount, vatPercent: Q.vatPercent, terms: Q.terms,
    ...(IS_BILL ? { dueDate: Q.dueDate, advance: Q.advance } : {})
  };
}

async function setStatus(status) {
  if (DIRTY && !confirm('You have changes that are not saved. They will be lost. Continue?')) return;
  let note = '';
  if (status === 'approved' && !confirm('Mark as APPROVED? It will be locked for editing.')) return;
  if (status === 'cancelled') { note = prompt('Reason for cancelling (optional):'); if (note === null) return; }
  if (status === 'submitted' && !confirm('Reopen for editing? Status goes back to Pending.')) return;
  try {
    Q = await API.post(`/api/quotations/${Q.id}/status`, { status, note });
    DIRTY = false; renderAll(); showStep(1); toast(STATUS_LABEL[Q.status]);
  } catch (e) { toast(e.message, true); }
}

function renderAll() { renderHeader(); bindBasics(); renderItems(); renderTerms(); updateTotals(); updatePreview(); }

(async function () {
  const id = param('id');
  ({ me: ME, settings: SETTINGS } = await initPage(IS_BILL ? 'bills' : (id ? 'quotes' : 'new')));
  try { Q = IS_BILL ? await API.get('/api/bills/' + BILL_ID) : (id ? await API.get('/api/quotations/' + id) : blankQuotation()); }
  catch (e) { toast(e.message, true); return; }
  if (IS_BILL) { $('#leaveBtn').href = 'bills.html'; document.title = 'Bill · Sizzle'; }
  bindItems(); bindTerms(); renderAll();

  $('#next1').onclick = () => { if (isLocked() || validateStep1()) showStep(2); };
  $('#back2').onclick = () => showStep(1);
  $('#next2').onclick = e => finish(e.currentTarget);
  $('#editAgain').onclick = () => showStep(1);
  showStep(1);

  window.addEventListener('resize', fitPreview);
  if (document.fonts) document.fonts.ready.then(fitPreview);
  window.addEventListener('beforeunload', e => { if (DIRTY) { e.preventDefault(); e.returnValue = ''; } });
})();