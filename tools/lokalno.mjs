// Пуска SwimWithSmile на твоя компютър с отделна локална база и измислени деца.
//   node tools/lokalno.mjs          → пуска сайта на http://localhost:8788
//   node tools/lokalno.mjs --nanovo → същото, но започва с чисти примерни данни
// Нищо не се качва в Cloudflare и живата база не се пипа.
import { spawn } from 'node:child_process';
import { existsSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = process.env.SWS_LOCAL_DB || join(homedir(), '.swimwithsmile-lokalno');
const URL_ = 'http://localhost:8788', EMAIL = 'trenior@example.com', PASS = 'lokalno1';
const win = process.platform === 'win32';

const post = async (action, payload = {}, token, q = '') => {
  const body = q ? payload : { action, payload, token };
  const r = await (await fetch(URL_ + '/exec' + q, { method: 'POST', body: JSON.stringify(body) })).json();
  if (!r.ok) throw Object.assign(new Error(r.message), { status: r.status });
  return r.data;
};
const up = async () => { try { return /API е активно/.test(await (await fetch(URL_ + '/exec')).text()); } catch { return false; } };

if (await up()) {
  console.log(`Вече има пуснат сайт на ${URL_}. Спри него първо (Ctrl+C в неговия терминал), ако искаш нов старт.`);
  process.exit(0);
}
if (process.argv.includes('--nanovo') && existsSync(data)) renameSync(data, data + '-staro-' + Date.now());

console.log('Пускам локалния сайт… (първия път може да отнеме минута)');
const srv = spawn('npx', ['--yes', 'wrangler@4', 'pages', 'dev', '.', '--port', '8788', '--ip', 'localhost', '--d1', 'DB=sws-lokalno', '--persist-to', data, '--compatibility-date', '2025-01-01', '--show-interactive-dev-session=false'],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: win, detached: !win, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
// wrangler пуска още процеси → спираме цялата група
const stop = () => { try { if (win) srv.kill(); else process.kill(-srv.pid, 'SIGTERM'); } catch {} };
let log = '';
for (const s of [srv.stdout, srv.stderr]) s.on('data', (b) => { log = (log + b).slice(-6000); if (process.env.DEBUG) process.stdout.write(b); });
srv.on('exit', (c) => { if (c) console.error('Локалният сайт спря:\n' + log); process.exit(c || 0); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop);
process.on('exit', stop);

const t0 = Date.now();
while (!(await up())) {
  if (Date.now() - t0 > 240000) { console.error('Не тръгна за 4 минути.\n' + log); process.exit(1); }
  await new Promise((r) => setTimeout(r, 700));
}

// Празна база → отбор, треньор и 14 измислени плувци
try {
  await post('', { tables: {
    Teams: [{ id: 'lokalno', name: 'Тестов отбор', poolLength: '25', ownerId: 'treniorA' }],
    Coaches: [
      { id: 'treniorA', fullName: 'Иван Тестов', email: EMAIL, passwordHash: PASS, active: 'TRUE', teamId: 'lokalno', role: 'owner' },
      { id: 'treniorB', fullName: 'Мая Примерова', email: 'treniorka@example.com', passwordHash: PASS, active: 'TRUE', teamId: 'lokalno', role: 'coach' }],
    Achievements: [['Първи 25 метра', 'swim', 'Техника', 'стикер'], ['Скок от стартов блок', 'dive', 'Смелост', 'медал'], ['Пълна тренировка без спиране', 'timer', 'Издръжливост', ''], ['Месец без отсъствие', 'calendar', 'Постоянство', 'грамота']]
      .map(([name, icon, category, reward], i) => ({ id: 'otl' + i, name, icon, category, reward, isActive: 'TRUE', teamId: 'lokalno' })),
  }, props: { PEPPER: 'samo-lokalno' } }, null, '?import=1');
} catch (e) { if (e.status !== 403) { console.error('Базата не се подготви: ' + e.message); process.exit(1); } }

let info = '';
try {
  const { token } = await post('login', { login: EMAIL, password: PASS });
  if (!(await post('children', {}, token)).length) {
    await post('createDemo', {}, token);
    await post('samplePrizes', {}, token);
    await post('publishPrizes', {}, token);
    const { due } = await post('prizes', {}, token);
    // оставяме няколко за връчване, останалите вече са дадени
    for (const x of due.slice(0, -4)) await post('givePrize', { data: { childId: x.childId, prizeId: x.prizeId } }, token);
  }
  const kid = (await post('children', {}, token)).find((k) => k.firstName === 'Мария') || (await post('children', {}, token))[0];
  if (kid) info = `\n  Като родител    код ${(await post('child', { id: kid.id }, token)).parentCode}  (${kid.firstName}, измислено дете)`;
} catch (e) { info = `\n  (Примерните данни не се заредиха: ${e.message})`; }

console.log(`
  ГОТОВО: ${URL_}

  Като треньор    ${EMAIL}   парола ${PASS}${info}

  Всичко е само на този компютър. Спираш го с Ctrl+C.
`);
if (!process.env.CI && process.stdout.isTTY) spawn(win ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open', win ? ['/c', 'start', URL_] : [URL_], { stdio: 'ignore' }).on('error', () => {});
