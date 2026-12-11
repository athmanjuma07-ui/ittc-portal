const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
const IS_ADMIN = location.pathname.includes('/admin/');
const ROOT = IS_ADMIN ? '../' : '';
const ROOT_URL = new URL(ROOT || './', location.href).href;
const STATUS_LABELS = { none: 'Not started', pending: 'Under review', admitted: 'Admitted', rejected: 'Not successful' };
const PHONE_RE = /^(\+?254|0)[17]\d{8}$/;

const $ = (sel) => document.querySelector(sel);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(d, withTime) {
  if (!d) return '';
  const opts = { day: 'numeric', month: 'short', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  return new Date(d).toLocaleString('en-KE', opts);
}

/* ---------- Messages ---------- */
function showMsg(type, text, target = '#messages') {
  const box = $(target);
  if (!box) return alert(text);
  box.innerHTML = `<div class="msg ${type}">${esc(text)}</div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function flash(type, text) { sessionStorage.setItem('flash', JSON.stringify([type, text])); }
function showFlash() {
  try {
    const f = JSON.parse(sessionStorage.getItem('flash'));
    if (f) { sessionStorage.removeItem('flash'); showMsg(f[0], f[1]); }
  } catch (e) {}
}
function go(page) { location.href = ROOT + page; }

function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || 'Please wait...'; btn.disabled = true; }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
}

/* ---------- Header and footer ---------- */
function renderLayout(subtitle, links = []) {
  const home = IS_ADMIN ? ROOT + 'admin/index.html' : ROOT + 'index.html';
  $('#site-header').innerHTML = `
    <a class="brand" href="${home}">
      <img src="${ROOT}assets/logo.png" alt="ITTC logo" onerror="this.style.display='none'">
      <div><h1>${esc(CONFIG.SITE_NAME)}</h1><small>${esc(subtitle)}</small></div>
    </a>
    <div class="user">
      ${links.map(l => l.text
        ? `<span>${esc(l.text)}</span>`
        : `<a class="btn small secondary" href="${l.href || '#'}" ${l.id ? `id="${l.id}"` : ''}>${esc(l.label)}</a>`).join('')}
    </div>`;
  $('#site-footer').innerHTML =
    `&copy; ${new Date().getFullYear()} ${esc(CONFIG.SITE_NAME)} &middot; ${esc(CONFIG.PHONE)} &middot; ${esc(CONFIG.EMAIL)}`;

  const out = $('#logout-link');
  if (out) out.addEventListener('click', async (e) => {
    e.preventDefault();
    await sb.auth.signOut();
    flash('success', 'You have logged out.');
    go(IS_ADMIN ? 'admin/login.html' : 'index.html');
  });
}

/* ---------- Login checks ---------- */
async function getUser() {
  const { data: { session } } = await sb.auth.getSession();
  return session ? session.user : null;
}
async function requireUser() {
  const user = await getUser();
  if (!user) { flash('error', 'Please log in first.'); go('index.html'); throw new Error('redirect'); }
  return user;
}
async function getStaff(user) {
  const { data } = await sb.from('staff').select('name').eq('user_id', user.id).maybeSingle();
  return data;
}
async function requireStaff() {
  const user = await getUser();
  const staff = user ? await getStaff(user) : null;
  if (!staff) {
    if (user) await sb.auth.signOut();
    flash('error', 'Please log in with a staff account.');
    go('admin/login.html');
    throw new Error('redirect');
  }
  return { user, staff };
}

/* ---------- Applications and letters ---------- */
function flattenApp(a) {
  return { ...a, course_name: a.courses ? a.courses.name : '', department: a.courses ? a.courses.department : '' };
}

async function buildLetter(app) {
  const res = await fetch(ROOT + 'templates/' + LetterCore.templateFor(app.department));
  if (!res.ok) throw new Error('Letter template not found.');
  return LetterCore.stampLetter(PDFLib, await res.arrayBuffer(), app);
}

function downloadBytes(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function apiPost(path, body) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(ROOT + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session ? session.access_token : '') },
    body: JSON.stringify(body || {})
  });
  let json = {};
  try { json = await res.json(); } catch (e) {}
  if (!res.ok) throw new Error(json.error || 'Request failed (' + res.status + ')');
  return json;
}