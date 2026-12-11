const m = require('./_mail.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const db = m.adminClient();
    const caller = await m.getCaller(req, db);
    if (!caller) return res.status(401).json({ error: 'Please log in again.' });

    const { data: row } = await db.from('applications').select('*, courses(name, department)').eq('user_id', caller.id).maybeSingle();
    if (!row) return res.status(404).json({ error: 'Application not found.' });
    const app = m.flatten(row);
    const origin = m.getOrigin(req);

    await m.sendMail({
      to: app.email,
      origin,
      subject: 'Application received - ' + app.ref_no,
      html: `<p>Dear ${m.esc(app.full_name)},</p>
             <p>We have received your application to ${m.SITE_NAME}.</p>
             ${m.detailsTable(app)}
             <p>The admissions office will review it, and we will email you once a decision is made.</p>
             ${m.button(origin + '/index.html', 'Check application status')}`
    });
    return res.json({ ok: true });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Email could not be sent.' });
  }
};