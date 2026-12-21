/* Bills list: filters, edit, Arabic & PDF, delete (admin) */
let ME, SETTINGS, LIST = [];
const FILTERS = ['fCustomer', 'fProject', 'fMin', 'fMax', 'fFrom', 'fTo'];

async function load() {
  LIST = await API.get('/api/bills');
  draw();
}

function filtered() {
  const c = $('#fCustomer').value.trim().toLowerCase();
  const p = $('#fProject').value.trim().toLowerCase();
  const min = $('#fMin').value === '' ? null : Number($('#fMin').value);
  const max = $('#fMax').value === '' ? null : Number($('#fMax').value);
  const from = $('#fFrom').value, to = $('#fTo').value;
  return LIST.filter(b =>
    (!c || b.customerName.toLowerCase().includes(c)) &&
    (!p || b.project.toLowerCase().includes(p)) &&
    (min === null || b.total >= min) &&
    (max === null || b.total <= max) &&
    (!from || b.dueDate >= from) &&
    (!to || b.dueDate <= to));
}

function draw() {
  const rows = filtered();
  const dec = SETTINGS.decimals;
  if (!rows.length) {
    $('#tbl').innerHTML = `<tr><td class="empty">${LIST.length ? 'No bills match these filters.' : 'No bills yet. Approve a quotation, then use “Convert to bill” on the Quotations page.'}</td></tr>`;
    return;
  }
  const sum = k => rows.reduce((s, b) => s + b[k], 0);
  $('#tbl').innerHTML = `
    <thead><tr>
      <th>Bill no.</th><th>Date</th><th>Quotation</th><th>Customer</th><th>Project</th>
      <th style="text-align:end">Total (OMR)</th><th style="text-align:end">Advance</th><th style="text-align:end">Remaining</th>
      <th>Due date</th><th>Arabic</th><th>Actions</th>
    </tr></thead>
    <tbody>${rows.map(b => `<tr data-id="${b.id}">
      <td><a href="editor.html?bill=${b.id}">${esc(b.number)}</a></td>
      <td>${fmtDate(b.date)}</td>
      <td>${b.quotationId ? `<a href="editor.html?id=${b.quotationId}">${esc(b.quotationNumber)}</a>` : esc(b.quotationNumber)}</td>
      <td>${esc(b.customerName)}</td>
      <td>${esc(b.project)}</td>
      <td class="num">${Calc.fmtMoney(b.total, dec)}</td>
      <td class="num">${Calc.fmtMoney(b.advance, dec)}</td>
      <td class="num"><b>${Calc.fmtMoney(b.remaining, dec)}</b></td>
      <td>${fmtDate(b.dueDate)}</td>
      <td>${b.arabicReady ? '<span class="tag tag-ok">Ready</span>' : '<span class="tag tag-warn">Not ready</span>'}</td>
      <td><div class="btns">
        <a class="btn btn-sm" href="editor.html?bill=${b.id}">Edit</a>
        <a class="btn btn-sm" href="arabic.html?bill=${b.id}">Arabic &amp; PDF</a>
        ${b.arabicReady ? `<button class="btn btn-sm" data-act="pdf">Download PDF</button>` : ''}
        ${ME.role === 'admin' ? `<button class="btn btn-sm btn-bad" data-act="delete">Delete</button>` : ''}
      </div></td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="5">${rows.length} bill(s)</td>
      <td class="num">${Calc.fmtMoney(sum('total'), dec)}</td><td class="num">${Calc.fmtMoney(sum('advance'), dec)}</td>
      <td class="num">${Calc.fmtMoney(sum('remaining'), dec)}</td><td colspan="3"></td></tr></tfoot>`;
}

async function act(id, a, btn) {
  const b = LIST.find(x => x.id === id);
  try {
    if (a === 'delete') {
      if (!confirm('Delete bill ' + b.number + ' permanently? This cannot be undone.')) return;
      await API.del('/api/bills/' + id); toast('Bill deleted');
      await load();
    } else if (a === 'pdf') {
      btn.disabled = true; btn.textContent = 'Preparing…';
      const full = await API.get('/api/bills/' + id);
      await exportQuotePdf(full, SETTINGS, 'ar');
      btn.disabled = false; btn.textContent = 'Download PDF';
    }
  } catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
}

(async function () {
  ({ me: ME, settings: SETTINGS } = await initPage('bills'));
  FILTERS.forEach(id => $('#' + id).addEventListener('input', draw));
  $('#clearBtn').onclick = () => { FILTERS.forEach(id => $('#' + id).value = ''); draw(); };
  $('#tbl').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    act(Number(b.closest('tr').dataset.id), b.dataset.act, b);
  });
  load();
})();