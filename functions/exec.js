// SwimWithSmile API на Cloudflare Pages Functions + D1.
// POST /exec            { action, payload, token } → { ok, data } (същото като Apps Script)
// GET  /exec?ics=КЛЮЧ   → абонамент за Google Calendar
// POST /exec?import=1   → еднократен пренос от Google Sheet (само при празна база)
import { createCore } from './_lib/core.js';
import { parseIcs } from './_lib/ics.js';
import { hmac256 } from './_lib/util.js';

const SCHEMA = createCore({ store: {}, ops: [], props: {} }).SCHEMA;
const TABLES = Object.keys(SCHEMA);
const CAL_TTL = 10 * 60 * 1000;      // календарът се обновява най-много на 10 мин
const CAL_ACTIONS = { today: 1, month: 1, calendarEvents: 1, calendarSettings: 1, parentDashboard: 1 };
const PARENT_TTL = 3 * 3600 * 1000;   // по-стар календар родителят изчаква да се обнови, за да не види отменен час

// Кеш в паметта на isolate-а: таблиците + версията им в D1 (Meta.ver)
const MEM = { ver: null, tables: null, props: null, schemaOk: false };

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });
const q = (n) => '"' + n + '"';

async function ensureSchema(db) {
  if (MEM.schemaOk) return;
  const stmts = TABLES.map((t) => db.prepare(`CREATE TABLE IF NOT EXISTS ${q(t)} (${SCHEMA[t].map((c) => c === 'id' ? '"id" TEXT PRIMARY KEY' : `${q(c)} TEXT NOT NULL DEFAULT ''`).join(', ')})`));
  stmts.push(db.prepare('CREATE TABLE IF NOT EXISTS "Props" ("k" TEXT PRIMARY KEY, "v" TEXT)'));
  stmts.push(db.prepare('CREATE TABLE IF NOT EXISTS "Meta" ("k" TEXT PRIMARY KEY, "v" TEXT)'));
  stmts.push(db.prepare('CREATE TABLE IF NOT EXISTS "CalCache" ("k" TEXT PRIMARY KEY, "fetchedAt" TEXT, "events" TEXT, "error" TEXT, "url" TEXT)'));
  stmts.push(db.prepare('CREATE TABLE IF NOT EXISTS "CodeTries" ("k" TEXT PRIMARY KEY, "n" INTEGER NOT NULL, "until" INTEGER NOT NULL)'));
  stmts.push(db.prepare('CREATE INDEX IF NOT EXISTS "ix_part_session" ON "Participants" ("sessionId")'));
  await db.batch(stmts);
  // нови колони (при промяна на SCHEMA)
  const infos = await db.batch(TABLES.map((t) => db.prepare(`PRAGMA table_info(${q(t)})`)));
  const add = [];
  infos.forEach((r, i) => {
    const have = new Set((r.results || []).map((x) => x.name));
    SCHEMA[TABLES[i]].forEach((c) => { if (!have.has(c)) add.push(db.prepare(`ALTER TABLE ${q(TABLES[i])} ADD COLUMN ${q(c)} TEXT NOT NULL DEFAULT ''`)); });
  });
  if (add.length) { await db.batch(add); MEM.ver = null; }
  MEM.schemaOk = true;
}

/* ---------- Защита срещу налучкване на родителски кодове ----------
   Броят се само грешните кодове от един адрес (за IPv6 — от една /64 мрежа).
   Опитът се записва ПРЕДИ проверката, за да не минат много едновременни заявки,
   и се връща, ако кодът е верен. Пазим хеш на адреса, не самия адрес. */
const TRY_LIMITS = [{ id: 'q', max: 10, ms: 15 * 60 * 1000 }, { id: 'd', max: 50, ms: 24 * 3600 * 1000 }];
function netOf(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}
async function takeTry(db, request, pepper) {
  const now = Date.now();
  const who = Array.from(hmac256('try:' + netOf(request.headers.get('CF-Connecting-IP') || 'local'), pepper || 'sws')).slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
  const keys = TRY_LIMITS.map((l) => l.id + ':' + who);
  const res = await db.batch(TRY_LIMITS.map((l, i) => db.prepare('INSERT INTO "CodeTries" (k, n, until) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN until <= ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until <= ?3 THEN ?2 ELSE until END RETURNING n, until').bind(keys[i], now + l.ms, now)));
  let wait = 0;
  res.forEach((r, i) => { const x = r.results[0]; if (x.n > TRY_LIMITS[i].max) wait = Math.max(wait, x.until - now); });
  return {
    wait,
    giveBack: () => db.batch(keys.map((k) => db.prepare('UPDATE "CodeTries" SET n = MAX(n - 1, 0) WHERE k = ?').bind(k))),
    cleanup: () => db.prepare('DELETE FROM "CodeTries" WHERE until <= ?').bind(now).run(),
  };
}
function waitText(ms) {
  const min = Math.ceil(ms / 60000);
  return min <= 1 ? 'след 1 минута' : min < 60 ? 'след ' + min + ' минути' : min <= 90 ? 'след около час' : 'след около ' + Math.round(min / 60) + ' часа';
}

async function load(db) {
  const row = await db.prepare('SELECT v FROM "Meta" WHERE k = \'ver\'').first();
  const ver = row ? row.v : '0';
  if (MEM.tables && MEM.ver === ver) return;
  const res = await db.batch(TABLES.map((t) => db.prepare(`SELECT * FROM ${q(t)} ORDER BY rowid`)).concat([db.prepare('SELECT k, v FROM "Props"')]));
  const tables = {};
  TABLES.forEach((t, i) => { tables[t] = res[i].results || []; });
  const props = {};
  (res[TABLES.length].results || []).forEach((r) => { props[r.k] = r.v; });
  MEM.tables = tables; MEM.props = props; MEM.ver = ver;
}

// Записите от заявката → D1 (на порции, всяка порция е транзакция)
async function flush(db, ops, store, props, baseVer) {
  if (!ops.length) return;
  const st = [];
  for (const o of ops) {
    if (o.op === 'insert') {
      const cols = SCHEMA[o.table];
      st.push(db.prepare(`INSERT OR REPLACE INTO ${q(o.table)} (${cols.map(q).join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => o.row[c] ?? '')));
    } else if (o.op === 'update') {
      const ks = Object.keys(o.set);
      st.push(db.prepare(`UPDATE ${q(o.table)} SET ${ks.map((k) => q(k) + ' = ?').join(', ')} WHERE id = ?`).bind(...ks.map((k) => o.set[k]), o.id));
    } else if (o.op === 'delete') {
      for (let i = 0; i < o.ids.length; i += 90) {
        const part = o.ids.slice(i, i + 90);
        st.push(db.prepare(`DELETE FROM ${q(o.table)} WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part));
      }
    } else if (o.op === 'prop') {
      st.push(db.prepare('INSERT OR REPLACE INTO "Props" (k, v) VALUES (?, ?)').bind(o.k, o.v));
    }
  }
  const ver = String(Date.now()) + Math.floor(Math.random() * 1e6);
  st.push(db.prepare('INSERT OR REPLACE INTO "Meta" (k, v) VALUES (\'ver\', ?)').bind(ver));
  // Версията в базата точно преди нашия запис (в същата транзакция)
  st.unshift(db.prepare('SELECT v FROM "Meta" WHERE k = \'ver\''));
  let prev = null;
  for (let i = 0; i < st.length; i += 400) {
    const res = await db.batch(st.slice(i, i + 400));
    if (i === 0) { const row = (res[0].results || [])[0]; prev = row ? row.v : '0'; }
  }
  // Друга заявка е записала междувременно → нашето копие е непълно, следващата заявка чете наново от базата
  if (st.length > 400 || prev !== baseVer) { MEM.ver = null; return; }
  MEM.tables = store; MEM.props = props; MEM.ver = ver;
}

/* ---------- Google Calendar (таен iCal адрес) ---------- */
function ymdOff(days) {
  const d = new Date(Date.now() + 3 * 3600000 + days * 86400000);
  return d.toISOString().slice(0, 10);
}
async function refreshCal(db, key, url) {
  let events = null, error = null;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'SwimWithSmile/1.0' }, cf: { cacheTtl: 0 } });
    if (!r.ok) throw new Error(r.status === 404 ? 'Адресът не е намерен (404) — копирай го наново от Google Calendar.' : 'Google Calendar върна грешка ' + r.status);
    const text = await r.text();
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('Това не е iCal адрес — трябва „Таен адрес във формат iCal".');
    events = parseIcs(text, ymdOff(-35), ymdOff(150));
  } catch (e) { error = String(e.message || e).slice(0, 300); }
  const now = new Date().toISOString();
  if (events) await db.prepare('INSERT OR REPLACE INTO "CalCache" (k, fetchedAt, events, error, url) VALUES (?, ?, ?, NULL, ?)').bind(key, now, JSON.stringify(events), url).run();
  else await db.prepare('INSERT INTO "CalCache" (k, fetchedAt, events, error, url) VALUES (?, ?, \'[]\', ?, ?) ON CONFLICT(k) DO UPDATE SET error = excluded.error, url = excluded.url').bind(key, now, error, url).run();
  return { events: events || [], fetchedAt: now, error, url };
}
async function loadCalCache(db) {
  const r = await db.prepare('SELECT k, fetchedAt, events, error, url FROM "CalCache"').all();
  const m = {};
  (r.results || []).forEach((x) => { let ev = []; try { ev = JSON.parse(x.events || '[]'); } catch {} m[x.k] = { events: ev, fetchedAt: x.fetchedAt, error: x.error, url: x.url }; });
  return m;
}
// Календарите, нужни за заявката: на треньорите от отбора на този токен
// (+ за „Днес" — и моите календари от другите ми отбори). Ключът е iCal адресът.
function teamCalCoaches(store, token, action, code) {
  // Родител: календарите на отбора на детето с този код (грешен код → никакви)
  if (action === 'parentDashboard') {
    const kid = (store.Children || []).filter((c) => c.parentCode === code && /^(true|1|да)$/i.test(c.isActive));
    return kid.length === 1 ? calsOf((store.Coaches || []).filter((c) => c.teamId === kid[0].teamId)) : [];
  }
  const id = String(token || '').slice(0, String(token || '').lastIndexOf('.'));
  const me = (store.Coaches || []).find((c) => c.id === id);
  if (!me) return [];
  const email = String(me.email || '').trim().toLowerCase();
  return calsOf((store.Coaches || []).filter((c) => c.teamId === me.teamId || (action === 'today' && String(c.email || '').trim().toLowerCase() === email)));
}
function calsOf(coaches) {
  const seen = {};
  return coaches.filter((c) => /^(true|1|да)$/i.test(c.active) && /^true$/i.test(c.calendarOn) && /^https?:\/\//i.test(c.icsUrl || ''))
    .map((c) => ({ key: String(c.icsUrl).trim(), url: String(c.icsUrl).trim() }))
    .filter((x) => x.key && !seen[x.key] && (seen[x.key] = 1));
}

/* ---------- Имейли (Brevo) след заявката ---------- */
async function sendOutbox(env, db) {
  if (!env.BREVO_KEY || !env.BREVO_SENDER) return;
  const r = await db.prepare('SELECT * FROM "Outbox" WHERE status = \'pending\' LIMIT 20').all();
  for (const row of r.results || []) {
    let status = 'sent', error = '';
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { 'api-key': env.BREVO_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: env.BREVO_NAME || 'SwimWithSmile', email: env.BREVO_SENDER }, to: [{ email: row.toEmail, name: row.toName || undefined }], subject: row.subject,
          htmlContent: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0B2545;line-height:1.5"><div style="background:linear-gradient(135deg,#46D6F7,#1F5FD6);color:#fff;padding:18px 22px;border-radius:16px 16px 0 0;font-weight:800;font-size:18px">🌊 SwimWithSmile</div><div style="background:#fff;border:1px solid #E3ECFA;border-top:0;padding:22px;border-radius:0 0 16px 16px">' + row.html + '</div></div>' }),
      });
      if (!res.ok) { status = 'error'; error = 'HTTP ' + res.status; }
    } catch (e) { status = 'error'; error = String(e.message || e).slice(0, 200); }
    await db.prepare('UPDATE "Outbox" SET status = ?, sentAt = ?, error = ? WHERE id = ?').bind(status, new Date().toISOString(), error, row.id).run();
  }
  MEM.ver = null; // Outbox е сменен извън паметта
}

/* ---------- Еднократен пренос от Google Sheet ---------- */
async function doImport(env, db, body) {
  const cnt = await db.prepare('SELECT COUNT(*) AS n FROM "Teams"').first();
  if (cnt && cnt.n > 0 && !(env.IMPORT_KEY && body.key === env.IMPORT_KEY)) return json({ ok: false, status: 403, message: 'Базата вече има данни — преносът е заключен.' }, 403);
  const tables = body.tables || {}, props = body.props || {};
  const st = [];
  for (const t of TABLES) {
    const cols = SCHEMA[t];
    for (const r of tables[t] || []) {
      if (!r || r.id === undefined || r.id === null || r.id === '') continue;
      st.push(db.prepare(`INSERT OR REPLACE INTO ${q(t)} (${cols.map(q).join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => r[c] === undefined || r[c] === null ? '' : String(r[c]))));
    }
  }
  for (const k of Object.keys(props)) if (/^(PEPPER|LEGACY_TEAM_ID)$/.test(k) && props[k]) st.push(db.prepare('INSERT OR REPLACE INTO "Props" (k, v) VALUES (?, ?)').bind(k, String(props[k])));
  st.push(db.prepare('INSERT OR REPLACE INTO "Meta" (k, v) VALUES (\'ver\', ?)').bind('imp' + Date.now()));
  for (let i = 0; i < st.length; i += 400) await db.batch(st.slice(i, i + 400));
  MEM.ver = null;
  // довършване: умения и ключ за календара на всеки отбор
  await load(db);
  const store = {}; TABLES.forEach((t) => { store[t] = MEM.tables[t].slice(); });
  const ops = [], p = { ...MEM.props };
  const core = createCore({ store, ops, props: p, env });
  store.Teams.forEach((t) => {
    if (!store.Skills.some((s) => s.teamId === t.id)) core.seedSkills_(t.id);
    if (!t.icsKey) core.updateById_('Teams', t.id, { icsKey: core.newKey_() });
  });
  await flush(db, ops, store, p, MEM.ver);
  const counts = {}; TABLES.forEach((t) => { counts[t] = (MEM.tables[t] || []).length; });
  return json({ ok: true, data: { imported: counts } });
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (!db) return json({ ok: false, status: 500, message: 'Липсва D1 базата (binding „DB") в Cloudflare → Settings → Bindings.' }, 500);
  const url = new URL(request.url);
  const origin = env.APP_URL || url.origin;

  try {
    await ensureSchema(db);

    if (request.method === 'GET') {
      const key = url.searchParams.get('ics');
      if (!key) return new Response('SwimWithSmile API е активно.', { headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS } });
      await load(db);
      const store = {}; TABLES.forEach((t) => { store[t] = MEM.tables[t]; });
      const core = createCore({ store, ops: [], props: { ...MEM.props }, env, origin });
      try {
        return new Response(core.buildIcs_(key, url.searchParams.get('coach')), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'max-age=600' } });
      } catch (e) { return new Response('Грешка: ' + e.message, { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    }

    let body;
    try { body = JSON.parse(await request.text() || '{}'); } catch { return json({ ok: false, status: 400, message: 'Невалидна заявка.' }); }
    if (url.searchParams.has('import')) return await doImport(env, db, body);

    await load(db);
    const baseVer = MEM.ver;
    const store = {}; TABLES.forEach((t) => { store[t] = MEM.tables[t].slice(); });
    const props = { ...MEM.props };
    const ops = [], calDirty = {};

    const action = body.action;
    const code = action === 'parentDashboard' ? String((body.payload || {}).code || '').trim() : '';
    let tries = null;
    if (/^\d{8}$/.test(code)) {
      tries = await takeTry(db, request, props.PEPPER);
      if (tries.wait) return json({ ok: false, status: 429, message: 'Твърде много грешни опити. Опитай пак ' + waitText(tries.wait) + '.' });
    }

    // Календар: от кеша; ако е стар — обновяваме (fresh → веднага, иначе във фона)
    let calcache = {};
    const cals = CAL_ACTIONS[action] ? teamCalCoaches(store, body.token, action, code) : [];
    if (cals.length) {
      calcache = await loadCalCache(db);
      const fresh = !code && body.payload && body.payload.fresh;
      const old = (x) => code && Date.now() - Date.parse(x.fetchedAt) > PARENT_TTL;
      const need = cals.filter((c) => {
        const x = calcache[c.key];
        return fresh || !x || x.url !== c.url || !x.fetchedAt || Date.now() - Date.parse(x.fetchedAt) > CAL_TTL;
      });
      if (need.length) {
        const missing = need.filter((c) => fresh || !calcache[c.key] || calcache[c.key].url !== c.url || old(calcache[c.key]));
        const later = need.filter((c) => !missing.includes(c));
        for (const c of missing) {
          const was = calcache[c.key], now = await refreshCal(db, c.key, c.url);
          if (now.error && was && was.url === c.url) now.events = was.events; // няма връзка с Google → последното известно
          calcache[c.key] = now;
        }
        if (later.length) context.waitUntil(Promise.all(later.map((c) => refreshCal(db, c.key, c.url))).catch(() => {}));
      }
    }

    const core = createCore({ store, ops, props, env, calcache, calDirty, origin });
    let out;
    try { out = core.handle_(body); }
    catch (e) { MEM.ver = null; return json({ ok: false, status: 500, message: 'Сървърна грешка: ' + (e && e.message ? e.message : e) }); }

    if (tries) context.waitUntil((out.status === 404 ? tries.cleanup() : tries.giveBack()).catch(() => {}));

    if (ops.length) {
      try { await flush(db, ops, store, props, baseVer); }
      catch (e) { MEM.ver = null; return json({ ok: false, status: 503, message: 'Не успях да запиша — опитай пак. (' + (e.message || e) + ')' }); }
      if (ops.some((o) => o.table === 'Outbox' && o.op === 'insert')) context.waitUntil(sendOutbox(env, db).catch(() => {}));
    }
    // Нов iCal адрес → изтегляме веднага, за да се види „свързан"
    const keys = Object.keys(calDirty);
    if (keys.length) {
      for (const k of keys) {
        if (/^https?:\/\//i.test(k)) await refreshCal(db, k, k);
      }
    }
    return json(out);
  } catch (e) {
    MEM.ver = null; MEM.schemaOk = false;
    return json({ ok: false, status: 500, message: 'Сървърна грешка: ' + (e && e.message ? e.message : e) }, 200);
  }
}
