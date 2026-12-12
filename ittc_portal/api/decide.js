const fs = require('fs');
const path = require('path');
const PDFLib = require('pdf-lib');
const LetterCore = require('./_letter-core.js');
const m = require('./_mail.js');

async function loadTemplate(file, origin) {
  const candidates = [
    path.join(__dirname, '..', 'templates', file),
    path.join(process.cwd(), 'templates', file)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p);
  }
  const res = await fetch(`${origin}/templates/${file}`);
  if (!res.ok) throw new Error('Letter template not found');
  return Buffer.from(await res.arrayBuffer());
}

async function sendLetter(db, app, origin) {
  try {
    const template = await loadTemplate(LetterCore.templateFor(app.department), origin);
    const pdf = await LetterCore.stampLetter(PDFLib, template, app);
    await m.sendMail({
      to: app.email,
      origin,
      subject: 'Offer of admission - ' + m.SITE_NAME,
      html: `<p>Dear ${m.esc(app.full_name)},</p>
             <p><strong>Congratulations!</strong> We are pleased to inform you that you have been offered admission to ${m.SITE_NAME}.</p>
             ${m.detailsTable(app)}
             <p>Your admission letter is <strong>attached to this email</strong>. Please read it carefully, print it, and bring it on the reporting day together with the requirements listed in it.</p>
             <p>You can also download it at any time from your portal account:</p>
             ${m.button(origin + '/index.html', 'Log in to download your letter')}`,
      attachments: [{ filename: LetterCore.letterFilename(app), content: Buffer.from(pdf), contentType: 'application/pdf' }]
    });
    await db.from('applications').update({ letter_emailed_at: new Date().toISOString() }).eq('id', app.id);
    return true;
  } catch (e) {
    console.error('Letter email failed:', e);
    return false;
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const db = m.adminClient();
    const caller = await m.getCaller(req, db);
    if (!caller) return res.status(401).json({ error: 'Please log in again.' });
    const { data: staff } = await db.from('staff').select('name').eq('user_id', caller.id).maybeSingle();
    if (!staff) return res.status(403).json({ error: 'Staff access only.' });

    const { id, action } = req.body || {};
    const { data: row } = await db.from('applications').select('*, courses(name, department)').eq('id', id).maybeSingle();
    if (!row) return res.status(404).json({ error: 'Application not found.' });
    const app = m.flatten(row);
    const origin = m.getOrigin(req);

    if (action === 'approve') {
      if (app.status === 'admitted') return res.status(400).json({ error: 'This applicant is already admitted.' });
      await db.from('applications').update({ status: 'admitted', decided_at: new Date().toISOString() }).eq('id', id);
      const emailed = await sendLetter(db, app, origin);
      return res.json({ ok: true, emailed, message: emailed
        ? 'Applicant admitted. The admission letter was emailed to ' + app.email + '.'
        : 'Applicant admitted, but the email could not be sent. Check the Gmail settings in Vercel, then click "Resend letter email".' });
    }

    if (action === 'reject') {
      if (app.status !== 'pending') return res.status(400).json({ error: 'Only pending applications can be rejected.' });
      await db.from('applications').update({ status: 'rejected', decided_at: new Date().toISOString() }).eq('id', id);
      let emailed = true;
      try {
        await m.sendMail({
          to: app.email,
          origin,
          subject: 'Your application to ' + m.SITE_NAME,
          html: `<p>Dear ${m.esc(app.full_name)},</p>
                 <p>Thank you for applying to ${m.SITE_NAME} (application no ${m.esc(app.ref_no)}).</p>
                 <p>We regret to inform you that your application was not successful this time. For more information, please contact the admissions office on 0740 214 129 / 0717 484 651 or info@ittc.ac.ke.</p>`
        });
      } catch (e) { console.error(e); emailed = false; }
      return res.json({ ok: true, emailed, message: emailed
        ? 'Application marked as not successful, and the applicant was notified.'
        : 'Application marked as not successful, but the notification email could not be sent.' });
    }

    if (action === 'resend') {
      if (app.status !== 'admitted') return res.status(400).json({ error: 'Only admitted applicants have a letter.' });
      const emailed = await sendLetter(db, app, origin);
      return res.json({ ok: true, emailed, message: emailed
        ? 'Admission letter emailed again to ' + app.email + '.'
        : 'The email could not be sent. Check the Gmail settings in Vercel.' });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
