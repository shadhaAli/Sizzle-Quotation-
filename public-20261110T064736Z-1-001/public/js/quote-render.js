/* Builds the printable quotation as separate A4 pages:
     Page 1 = details + items table + totals
     Page 2 = terms & conditions
     Page 3 = thank-you message
   Bills (q.kind === 'bill') use the same pages with bill number, due date and payments.
   lang = 'en' or 'ar'.  onlyPage = 1, 2 or 3 to draw just that page (editor preview);
   leave it out to draw all pages (PDF and Arabic preview). */

function qEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const qText = s => qEsc(s).replace(/\n/g, '<br>');

function qDate(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  const locale = lang === 'ar' ? 'ar-OM-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

function renderQuote(q, settings, lang, onlyPage) {
  const isAr = lang === 'ar';
  const isBill = q.kind === 'bill';
  const L = LABELS[lang], C = COMPANY[lang];
  const map = (q.ar && q.ar.map) || {};
  const t = (key, en) => (isAr && String(map[key] || '').trim()) ? map[key] : (en || '');
  const dec = settings.decimals == null ? 2 : settings.decimals;
  const totals = Calc.computeTotals(q);
  const tcols = Calc.textColumns(q);
  const acol = Calc.amountColumn(q);
  /* logo: English = images/sizzle.png, Arabic = images/سيزل.png (falls back to text if the file is missing) */
  const logo = cls => {
    if (isAr && settings.hasLogoAr !== false) return `<img class="${cls} logo-ar" src="${encodeURI('images/سيزل.png')}" alt="سيزل">`;
    if (!isAr && settings.hasLogoEn !== false) return `<img class="${cls} logo-en" src="images/sizzle.png" alt="SIZZLE">`;
    return `<span class="${cls} logo-text">${C.name}</span>`;
  };
  const terms = (q.terms || []).filter(x => String(x).trim());

  // which pages exist (the terms page is skipped in the PDF when there are no terms)
  const pages = terms.length || onlyPage === 2 ? [1, 2, 3] : [1, 3];
  const total = pages.length;
  const pageNo = p => `<div class="q-pageno">${L.page(pages.indexOf(p) + 1, total)}</div>`;

  const brand = `
    <div class="q-brand">
      ${logo('b-logo')}
      <div class="b-cr">${C.cr}</div>
    </div>`;

  const refParts = [];
  if (q.number) refParts.push(`<span dir="ltr">${qEsc(q.number)}</span>`);
  if (q.customer.name) refParts.push(qEsc(t('customerName', q.customer.name)));
  if (q.project) refParts.push(qEsc(t('project', q.project)));
  const ref = `<div class="q-ref">${refParts.join(' &nbsp;|&nbsp; ')}</div>`;

  /* ---------- page 1: table ---------- */
  function page1() {
    const head = `<tr><th class="c-no">${L.no}</th>${tcols.map(c => `<th>${qEsc(t('col.' + c.id, c.title))}</th>`).join('')}<th class="c-amt">${qEsc(t('col.' + acol.id, acol.title))}</th></tr>`;
    const body = (q.rows || []).map((r, i) => {
      const amt = r[acol.id];
      return `<tr><td class="c-no">${i + 1}</td>${tcols.map((c, ci) =>
        `<td class="${ci === 0 ? 'c-main' : ''}">${qText(t('row.' + i + '.' + c.id, r[c.id]))}</td>`).join('')}
        <td class="c-amt">${amt === '' || amt == null ? '' : Calc.fmtMoney(amt, dec)}</td></tr>`;
    }).join('');
    const span = tcols.length + 1;
    let foot = `<tr class="t-sub"><td colspan="${span}">${L.subtotal}</td><td class="c-amt">${Calc.fmtMoney(totals.subtotal, dec)}</td></tr>`;
    if (totals.discount > 0) foot += `<tr class="t-sub"><td colspan="${span}">${L.discount}</td><td class="c-amt">- ${Calc.fmtMoney(totals.discount, dec)}</td></tr>`;
    if (Calc.num(q.vatPercent) > 0) foot += `<tr class="t-sub"><td colspan="${span}">${L.vat(q.vatPercent)}</td><td class="c-amt">${Calc.fmtMoney(totals.vat, dec)}</td></tr>`;
    foot += `<tr class="t-total"><td colspan="${span}">${L.total}</td><td class="c-amt">${Calc.fmtMoney(totals.total, dec)}</td></tr>`;
    if (isBill) {
      const pay = Calc.billPayments(q);
      foot += `<tr class="t-sub"><td colspan="${span}">${L.advance}</td><td class="c-amt">${Calc.fmtMoney(pay.advance, dec)}</td></tr>`;
      foot += `<tr class="t-total"><td colspan="${span}">${L.remaining}</td><td class="c-amt">${Calc.fmtMoney(pay.remaining, dec)}</td></tr>`;
    }
    const meta = isBill
      ? `<tr><td>${L.billNo}</td><td>:</td><td dir="ltr">${qEsc(q.number || '—')}</td></tr>
          <tr><td>${L.date}</td><td>:</td><td>${qDate(q.date, lang)}</td></tr>
          <tr><td>${L.dueDate}</td><td>:</td><td>${qDate(q.dueDate, lang)}</td></tr>
          <tr><td>${L.quotationRef}</td><td>:</td><td dir="ltr">${qEsc(q.quotationNumber || '')}</td></tr>`
      : `<tr><td>${L.number}</td><td>:</td><td dir="ltr">${qEsc(q.number || '—')}</td></tr>
          <tr><td>${L.date}</td><td>:</td><td>${qDate(q.date, lang)}</td></tr>
          <tr><td>${L.validUntil}</td><td>:</td><td>${qDate(q.validUntil, lang)}</td></tr>`;

    return `
    <section class="q-page">
      ${brand}
      <header class="q-head">
        <h1>${isBill ? L.billTitle : L.title}</h1>
        <table class="q-meta">
          ${meta}
        </table>
      </header>
      <div class="q-parties">
        <div class="p-for">
          <div class="p-label">${L.preparedFor}</div>
          <div class="p-name">${qEsc(t('customerName', q.customer.name))}</div>
          <div class="p-sub">${qEsc(t('customerLocation', q.customer.location))}</div>
        </div>
        <div class="p-project">
          <div class="p-label">${L.project}</div>
          <div class="p-name">${qEsc(t('project', q.project))}</div>
        </div>
      </div>
      <table class="q-table">
        <thead>${head}</thead>
        <tbody>${body}</tbody>
        <tfoot>${foot}</tfoot>
      </table>
      ${pageNo(1)}
    </section>`;
  }

  /* ---------- page 2: terms ---------- */
  function page2() {
    return `
    <section class="q-page">
      ${brand}
      <h2 class="q-page-title">${L.terms}</h2>
      ${ref}
      ${terms.length
        ? `<ol class="q-terms">${terms.map((x, i) => `<li>${qText(t('term.' + i, x))}</li>`).join('')}</ol>`
        : `<p class="q-empty">${L.noTerms}</p>`}
      ${pageNo(2)}
    </section>`;
  }

  /* ---------- page 3: thank you ---------- */
  function page3() {
    return `
    <section class="q-page">
      ${brand}
      ${ref}
      <div class="thanks-wrap">
        <div class="thanks">
          <b>${C.thanksTitle}</b>
          <p>${C.thanks}</p>
          ${logo('f-logo')}
        </div>
        <p class="validity">${isBill ? L.dueNote(qDate(q.dueDate, lang)) : L.validity(settings.validityDays || 30)}</p>
      </div>
      ${pageNo(3)}
    </section>`;
  }

  const build = { 1: page1, 2: page2, 3: page3 };
  const list = onlyPage ? [onlyPage] : pages;
  // colour filter: paints the (very light) English logo in the brand maroon so it shows on the page
  const tint = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="logo-tint" color-interpolation-filters="sRGB"><feFlood flood-color="#571d25"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>`;
  return `<div class="q-doc ${isAr ? 'is-ar' : ''} ${q.department ? 'dept-' + q.department : ''}" dir="${isAr ? 'rtl' : 'ltr'}" lang="${lang}">${tint}${list.map(p => build[p]()).join('')}</div>`;
}

/* Ask the server to turn the rendered quotation into a real A4 PDF and download it */
async function exportQuotePdf(q, settings, lang) {
  const html = renderQuote(q, settings, lang);
  const r = await fetch((q.kind === 'bill' ? '/api/bills/' : '/api/quotations/') + q.id + '/pdf', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html, lang })
  });
  if (!r.ok) {
    let msg = 'Could not create the PDF.';
    try { msg = (await r.json()).error || msg; } catch (e) { /* not json */ }
    throw new Error(msg);
  }
  const blob = await r.blob();
  const cd = r.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = m ? decodeURIComponent(m[1]) : (q.number + (lang === 'ar' ? '_AR' : '_EN') + '.pdf');
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}