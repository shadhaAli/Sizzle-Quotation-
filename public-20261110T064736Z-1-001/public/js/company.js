/* FIXED CONTENT of the quotation (name, C.R number, thank-you text).
   Users cannot change this from the website. Edit this file in VS Code if
   the wording ever changes. */

const COMPANY = {
  en: {
    name: 'SIZZLE',
    cr: 'C.R:1325932',
    thanksTitle: 'Thank You!',
    thanks: 'We appreciate the opportunity to collaborate and create something exceptional together. SIZZLE is committed to delivering work that reflects premium quality, strategic thinking and lasting impact.'
  },
  ar: {
    name: 'سيزل',
    cr: 'س.ت:1325932',
    thanksTitle: 'شكراً لكم!',
    thanks: 'نقدّر لكم فرصة التعاون معاً لنصنع شيئاً استثنائياً. تلتزم سيزل بتقديم أعمال تعكس الجودة المتميزة والتفكير الاستراتيجي والأثر الدائم.'
  }
};

const LABELS = {
  en: {
    title: 'QUOTATION',
    number: 'Quotation No',
    date: 'Date',
    validUntil: 'Valid Until',
    preparedFor: 'Prepared For:',
    project: 'Project:',
    no: 'NO.',
    subtotal: 'Subtotal',
    discount: 'Discount',
    vat: p => 'VAT (' + p + '%)',
    total: 'Total (OMR)',
    terms: 'Terms & Conditions',
    noTerms: 'No terms & conditions added yet.',
    page: (a, b) => 'Page ' + a + ' of ' + b,
    validity: n => 'This quotation is valid for ' + n + ' days from the date of issue.',
    billTitle: 'BILL',
    billNo: 'Bill No',
    dueDate: 'Due Date',
    quotationRef: 'Quotation No',
    advance: 'Advance Payment',
    remaining: 'Remaining Payment',
    dueNote: d => 'The remaining payment is due by ' + d + '.'
  },
  ar: {
    title: 'عرض سعر',
    number: 'رقم العرض',
    date: 'التاريخ',
    validUntil: 'صالح حتى',
    preparedFor: 'مُعدّ لـ:',
    project: 'المشروع:',
    no: 'م',
    subtotal: 'المجموع الفرعي',
    discount: 'الخصم',
    vat: p => 'ضريبة القيمة المضافة (' + p + '%)',
    total: 'الإجمالي (ر.ع)',
    terms: 'الشروط والأحكام',
    noTerms: 'لم تتم إضافة شروط وأحكام بعد.',
    page: (a, b) => 'صفحة ' + a + ' من ' + b,
    validity: n => 'هذا العرض صالح لمدة ' + n + ' يوماً من تاريخ الإصدار.',
    billTitle: 'فاتورة',
    billNo: 'رقم الفاتورة',
    dueDate: 'تاريخ الاستحقاق',
    quotationRef: 'رقم عرض السعر',
    advance: 'الدفعة المقدمة',
    remaining: 'المبلغ المتبقي',
    dueNote: d => 'يُستحق المبلغ المتبقي بتاريخ ' + d + '.'
  }
};