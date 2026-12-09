// 🎓 Automatic thank-you / update emails to students, sent in the college's name (replies go to the college).
// Each can be switched off in "Form & emails". They never block the student's request: failures are only logged.
const tenant = require('./tenant');

module.exports = function studentMail(C) {
  const { db, mail, sec } = C;
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const DEF = { enquiry: true, application: true, admitted: true, refund: true };
  const on = async (k) => ({ ...DEF, ...((await db.getSetting('email_auto', null)) || {}) })[k];
  const first = (n) => String(n || '').trim().split(/\s+/)[0] || 'there';
  const contactsNote = () => {
    const t = tenant.cur(), cs = (t.contacts || []).slice(0, 3).map((c) => `${c.name}: +91 ${c.phone}`);
    return `Questions? Simply reply to this email${cs.length ? ' or call ' + cs.join(', ') : t.phone ? ' or call +91 ' + t.phone : ''}.`;
  };
  const fire = (p) => { Promise.resolve(p).catch((e) => console.error('student email', e.message)); };

  function enquiry(row) {
    fire((async () => {
      if (!row || !row.email || !(await on('enquiry'))) return;
      const t = tenant.cur();
      await mail.send({ to: row.email, kind: 'student_enquiry', subject: `Thank you for your enquiry, ${first(row.student_name)} — ${t.name}`,
        title: `Thank you, ${first(row.student_name)}! 🙏`,
        intro: `We have received your admission enquiry for ${t.name}. Our admission counsellor will call you shortly to guide you through the programme, fees and the admission process.`,
        rows: [['Reference number', row.ref_no], ['Programme', row.course || row.programme || '—'], ['City', row.city || '—'], ['Academic year', C.ACADEMIC_YEAR()]],
        note: `Please keep your reference number handy when we call.\n${contactsNote()}`,
        footer: 'We look forward to welcoming you!' });
    })());
  }
  function application(row, a, link) {
    fire((async () => {
      const to = (a && a.email) || (row && row.email);
      if (!to || !(await on('application'))) return;
      await mail.send({ to, kind: 'student_application', subject: `Application received · ${a.app_no} — ${tenant.cur().name}`,
        title: 'Your admission form is submitted ✅',
        intro: `Dear ${first(row.student_name)}, thank you for completing your ${String(a.admission_type || '').toLowerCase()} admission form. The next step is to pay the admission fee.`,
        rows: [['Application number', a.app_no], ['Programme', a.programme || '—'], ['Admission type', a.admission_type], ['Fee payable', inr((a.fee_amount || 0) - (a.paid_amount || 0))]],
        button: link ? { label: 'Pay fee / view my application', url: link } : undefined,
        note: `Pay safely from your application page by UPI or bank transfer. Your receipt is generated as soon as the admission office verifies the payment.\n${contactsNote()}` });
    })());
  }
  function admitted(row, a, pay, link) {
    fire((async () => {
      const to = (a && a.email) || (row && row.email);
      if (!to || !(await on('admitted'))) return;
      const full = (a.paid_amount || 0) >= (a.fee_amount || 0);
      await mail.send({ to, kind: 'student_admitted', subject: `${full ? 'Admission confirmed 🎉' : 'Payment received'} · ${a.app_no} — ${tenant.cur().name}`,
        title: full ? `Congratulations, ${first(row.student_name)}! 🎉` : 'Payment received — thank you',
        intro: full ? `Your ${String(a.admission_type || '').toLowerCase()} admission to ${tenant.cur().name} is confirmed. Welcome to the family!` : 'We have received and verified your payment.',
        rows: [['Application number', a.app_no], ['Programme', a.programme || '—'], ['Amount received', inr(pay.amount)], ['Receipt number', pay.receipt_no || '—'], ['Payment mode', pay.mode || '—'], ['Total paid', inr(a.paid_amount)]],
        button: link ? { label: 'Download my receipt', url: link } : undefined,
        note: `Keep this email and your receipt safe for future reference.\n${contactsNote()}` });
    })());
  }
  function refund(row, c, link) {
    fire((async () => {
      if (!row || !row.email || !(await on('refund'))) return;
      await mail.send({ to: row.email, kind: 'student_refund', subject: `Admission cancellation approved · ${c.case_no} — ${tenant.cur().name}`,
        title: 'Your cancellation is approved',
        intro: `Dear ${first(row.student_name)}, your admission cancellation request is approved. The refund will be paid to your bank account as per the college refund policy.`,
        rows: [['Case number', c.case_no], ['Refund amount', inr(c.refund_amount)]],
        button: link ? { label: 'Enter my bank details securely', url: link } : undefined,
        note: `For your safety, never share bank details over WhatsApp or phone — use only the secure link above.\n${contactsNote()}` });
    })());
  }
  return { enquiry, application, admitted, refund, DEF };
};
