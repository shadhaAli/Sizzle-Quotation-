/* Shared helpers used by BOTH the browser and server.js
   (totals, money formatting, and the list of texts that need Arabic). */
(function (root) {
  function num(v) {
    const n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }

  function amountColumn(q) {
    return (q.columns || []).find(c => c.type === 'amount');
  }

  function textColumns(q) {
    return (q.columns || []).filter(c => c.type === 'text');
  }

  const r3 = x => Math.round(x * 1000) / 1000;

  function computeTotals(q) {
    const col = amountColumn(q);
    const subtotal = col ? (q.rows || []).reduce((s, r) => s + num(r[col.id]), 0) : 0;
    const discount = Math.min(Math.max(num(q.discount), 0), subtotal);
    const taxable = subtotal - discount;
    const vat = taxable * num(q.vatPercent) / 100;
    return { subtotal: r3(subtotal), discount: r3(discount), vat: r3(vat), total: r3(taxable + vat) };
  }

  function fmtMoney(n, decimals) {
    const d = decimals == null ? 2 : decimals;
    return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  /* Every piece of free text that must appear in Arabic.
     key  = where the Arabic text is stored in q.ar.map
     en   = current English text */
  function arabicItems(q) {
    const items = [];
    const add = (key, en) => { if (String(en || '').trim()) items.push({ key, en: String(en) }); };
    add('customerName', q.customer && q.customer.name);
    add('customerLocation', q.customer && q.customer.location);
    add('project', q.project);
    (q.columns || []).forEach(c => add('col.' + c.id, c.title));
    const tcols = textColumns(q);
    (q.rows || []).forEach((r, i) => tcols.forEach(c => add('row.' + i + '.' + c.id, r[c.id])));
    (q.terms || []).forEach((t, i) => add('term.' + i, t));
    return items;
  }

  /* true when the saved Arabic no longer matches the English text */
  function arabicIsStale(q) {
    if (!q.ar || !q.ar.source) return true;
    return arabicItems(q).some(it => q.ar.source[it.key] !== it.en || !String(q.ar.map[it.key] || '').trim());
  }

  /* bills: advance payment and remaining payment */
  function billPayments(b) {
    const total = computeTotals(b).total;
    const advance = Math.min(Math.max(num(b.advance), 0), total);
    return { total, advance: r3(advance), remaining: r3(total - advance) };
  }

  const api = { num, amountColumn, textColumns, computeTotals, fmtMoney, arabicItems, arabicIsStale, billPayments };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);