const nodemailer = require('nodemailer');
const { createClient } = require('@supabase/supabase-js');

const SITE_NAME = 'International Teaching and Training Centre';
const CONTACT = 'P.O. Box 6443-00100, Nairobi &middot; 0740 214 129 / 0717 484 651 &middot; info@ittc.ac.ke';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD }
});

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function getOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

function button(url, label) {
  return `<p style="text-align:center;margin:24px 0"><a href="${url}" style="background:#f2a900;color:#1d2433;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:bold">${label}</a></p>`;
}

function detailsTable(app) {
  const r = (k, v) => `<tr><td style="padding:3px 12px 3px 0"><strong>${k}:</strong></td><td>${esc(v)}</td></tr>`;
  return `<table style="margin:12px 0">${r('Application no', app.ref_no)}${r('Course', app.course_name)}${r('Department', app.department)}${r('Intake', app.intake)}</table>`;
}

function layout(origin, content) {
  return `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #d9dee7;border-radius:8px;overflow:hidden">
    <div style="background:#0b4f8a;color:#fff;padding:14px 24px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="padding-right:12px"><img src="${origin}/assets/logo.png" alt="ITTC" width="56" style="display:block;background:#fff;border-radius:6px;padding:2px"></td>
        <td><h2 style="margin:0;font-size:18px;color:#fff">${SITE_NAME}</h2></td>
      </tr></table>
    </div>
    <div style="padding:24px;color:#1d2433;line-height:1.6;font-size:15px">${content}</div>
    <div style="background:#f4f6fa;padding:12px 24px;font-size:12px;color:#667085">${CONTACT}</div>
  </div>`;
}

async function sendMail({ to, subject, html, origin, attachments }) {
  await transporter.sendMail({
    from: `"ITTC Admissions" <${process.env.GMAIL_USER}>`,
    to, subject, html: layout(origin, html), attachments
  });
}

function adminClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function getCaller(req, db) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return error ? null : data.user;
}

function flatten(row) {
  return { ...row, course_name: row.courses ? row.courses.name : '', department: row.courses ? row.courses.department : '' };
}

module.exports = { SITE_NAME, esc, getOrigin, button, detailsTable, sendMail, adminClient, getCaller, flatten };