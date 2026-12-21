/* Quotation list: filters, archive, status, download */
let ME, SETTINGS, TAB = 'active', LIST = [];

const filtersIds = ['fCustomer', 'fProject', 'fMin', 'fMax', 'fStatus', 'fFrom', 'fTo'];

async function load() {
  LIST = await API.get('/api/quotations?archived=' + (TAB === 'archived' ? 1 : 0));
  draw();
}

function filtered() {
  const c = $('#fCustomer').value.trim().toLowerCase();
  const p = $('#fProject').value.trim().toLowerCase();
  const min = $('#fMin').value === '' ? null : Number($('#fMin').value);
  const max = $('#fMax').value === '' ? null : Number($('#fMax').value);
  const st = $('#fStatus').value, from = $('#fFrom').value, to = $('#fTo').value;
  return LIST.filter(q =>
    (!c || q.customerName.toLowerCase().includes(c)) &&
    (!p || q.project.toLowerCase().includes(p)) &&
    (min === null || q.total >= min) &&
    (max === null || q.total <= max) &&
    (!st || q.status === st) &&
    (!from || q.date >= from) &&
    (!to || q.date <= to));
}

function draw() {
  const rows = filtered();
  const dec = SETTINGS.decimals;
  const isAdmin = ME.role === 'admin';
  const archived = TAB === 'archived';
  if (!rows.length) {
    $('#tbl').innerHTML = `<tr><td class="empty">${LIST.length ? 'No quotations match these filters.' : (archived ? 'Nothing archived yet.' : 'No quotations yet. Use “+ New quotation” to create the first one.')}</td></tr>`;
    return;
  }
  const sum = rows.reduce((s, q) => s + q.total, 0);
  $('#tbl').innerHTML = `
    <thead><tr>
      <th>Quotation no.</th><th>Date</th><th>Customer</th><th>Project</th><th style="text-align:end">Total (OMR)</th>
      <th>Status</th><th>Arabic</th><th>${archived ? 'Archived on' : 'Last update'}</th><th>Actions</th>
    </tr></thead>
    <tbody>${rows.map(q => {
      const locked = q.status === 'approved' || q.status === 'cancelled';
      return `<tr data-id="${q.id}">
        <td><a href="editor.html?id=${q.id}">${esc(q.number)}</a></td>
        <td>${fmtDate(q.date)}</td>
        <td>${esc(q.customerName)}</td>
        <td>${esc(q.project)}</td>
        <td class="num">${Calc.fmtMoney(q.total, dec)}</td>
        <td>${statusBadge(q.status)}</td>
        <td>${q.arabicReady ? '<span class="tag tag-ok">Ready</span>' : '<span class="tag tag-warn">Not ready</span>'}</td>
        <td>${archived ? fmtDateTime(q.archivedAt) : fmtDateTime(q.updatedAt) + '<br><span class="tag">' + esc(q.updatedBy) + '</span>'}</td>
        <td><div class="btns">
          <a class="btn btn-sm" href="editor.html?id=${q.id}">${locked ? 'View' : 'Edit'}</a>
          <a class="btn btn-sm" href="arabic.html?id=${q.id}">Arabic &amp; PDF</a>
          ${q.arabicReady ? `<button class="btn btn-sm" data-act="pdf">Download PDF</button>` : ''}
          ${!locked ? `<button class="btn btn-sm btn-ok" data-act="approve">Approve</button>
                       <button class="btn btn-sm btn-bad" data-act="cancel">Cancel</button>`
                    : (isAdmin ? `<button class="btn btn-sm" data-act="reopen">Reopen</button>` : '')}
          ${q.status === 'approved' ? (q.billId
              ? `<a class="btn btn-sm" href="editor.html?bill=${q.billId}">View bill</a>`
              : `<button class="btn btn-sm btn-primary" data-act="bill">Convert to bill</button>`) : ''}
          <button class="btn btn-sm" data-act="duplicate">Copy</button>
          <button class="btn btn-sm" data-act="${archived ? 'restore' : 'archive'}">${archived ? 'Restore' : 'Archive'}</button>
          ${isAdmin ? `<button class="btn btn-sm btn-bad" data-act="delete">Delete</button>` : ''}
        </div></td></tr>`;
    }).join('')}</tbody>
    <tfoot><tr><td colspan="4">${rows.length} quotation(s)</td><td class="num">${Calc.fmtMoney(sum, dec)}</td><td colspan="4"></td></tr></tfoot>`;
}

async function act(id, a, btn) {
  const q = LIST.find(x => x.id === id);
  try {
    if (a === 'approve') {
      if (!confirm('Mark ' + q.number + ' as APPROVED? It will be locked for editing.')) return;
      await API.post(`/api/quotations/${id}/status`, { status: 'approved' }); toast('Approved');
    } else if (a === 'cancel') {
      const note = prompt('Cancel ' + q.number + '?\nReason (optional):');
      if (note === null) return;
      await API.post(`/api/quotations/${id}/status`, { status: 'cancelled', note }); toast('Cancelled');
    } else if (a === 'reopen') {
      if (!confirm('Reopen ' + q.number + ' for editing? Status goes back to Pending.')) return;
      await API.post(`/api/quotations/${id}/status`, { status: 'submitted' }); toast('Reopened');
    } else if (a === 'archive' || a === 'restore') {
      await API.post(`/api/quotations/${id}/archive`, { archived: a === 'archive' }); toast(a === 'archive' ? 'Archived' : 'Restored');
    } else if (a === 'bill') {
      if (!confirm('Convert ' + q.number + ' to a bill?')) return;
      const b = await API.post(`/api/quotations/${id}/bill`); location.href = 'editor.html?bill=' + b.id; return;
    } else if (a === 'duplicate') {
      const c = await API.post(`/api/quotations/${id}/duplicate`); location.href = 'editor.html?id=' + c.id; return;
    } else if (a === 'delete') {
      if (!confirm('Delete ' + q.number + ' permanently? This cannot be undone. (Use Archive to keep it.)')) return;
      await API.del(`/api/quotations/${id}`); toast('Deleted');
    } else if (a === 'pdf') {
      btn.disabled = true; btn.textContent = 'Preparing…';
      const full = await API.get(`/api/quotations/${id}`);
      await exportQuotePdf(full, SETTINGS, 'ar');
      btn.disabled = false; btn.textContent = 'Download PDF';
      return;
    }
    await load();
  } catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
}

(async function () {
  ({ me: ME, settings: SETTINGS } = await initPage('quotes'));
  $$('.tabs button').forEach(b => b.onclick = () => {
    $$('.tabs button').forEach(x => x.classList.toggle('active', x === b));
    TAB = b.dataset.tab; load();
  });
  filtersIds.forEach(id => $('#' + id).addEventListener('input', draw));
  $('#clearBtn').onclick = () => { filtersIds.forEach(id => $('#' + id).value = ''); draw(); };
  $('#tbl').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    act(Number(b.closest('tr').dataset.id), b.dataset.act, b);
  });
  load();
})();