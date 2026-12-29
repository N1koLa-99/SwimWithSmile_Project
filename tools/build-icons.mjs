// Прави js/icons.js от Google Material Symbols (Apache 2.0) и Microsoft Fluent (MIT, животните).
// Пуска се само когато се добавя нова икона:
//   mkdir /tmp/ic && cd /tmp/ic && npm i @iconify-json/material-symbols @iconify-json/fluent-emoji-high-contrast
//   node tools/build-icons.mjs /tmp/ic/node_modules
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const mods = process.argv[2];
if (!mods) { console.error('Дай папката node_modules с пакетите @iconify-json'); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const set = (n) => JSON.parse(readFileSync(join(mods, '@iconify-json', n, 'icons.json'), 'utf8'));
const G = set('material-symbols'), F = set('fluent-emoji-high-contrast');

// ключ в сайта → име в Google Material Symbols
const GOOGLE = {
  swim: 'pool', waves: 'waves', drop: 'water-drop', surf: 'surfing', dive: 'scuba-diving', bubbles: 'bubble-chart',
  float: 'accessibility-new', foot: 'barefoot', breath: 'air', fast: 'sprint', rocket: 'rocket-launch', bolt: 'bolt',
  fire: 'local-fire-department', timer: 'timer', party: 'celebration', star: 'kid-star', shine: 'star-shine', balance: 'self-improvement',
  strong: 'exercise', target: 'target', heart: 'favorite', verified: 'verified', diamond: 'diamond', whistle: 'sports',
  medal: 'workspace-premium', badge: 'award-star', podium: 'social-leaderboard', cup: 'trophy', military: 'military-tech',
  shirt: 'apparel', backpack: 'backpack', bottle: 'water-bottle', gift: 'featured-seasonal-and-gifts', ticket: 'local-activity', sticker: 'sticker', icecream: 'icecream',
  cake: 'cake', calendar: 'event-available', flag: 'flag', finish: 'sports-score', medical: 'stethoscope', nophone: 'phone-disabled',
  beach: 'beach-access', cancel: 'cancel', hidden: 'visibility-off', note: 'edit-note', mail: 'mail', archive: 'inventory-2', restore: 'unarchive',
  person: 'person', child: 'child-care', warning: 'warning', phone: 'call', science: 'science', camera: 'add-a-photo', tap: 'touch-app',
  mood1: 'sentiment-very-satisfied', mood2: 'sentiment-satisfied', mood3: 'sentiment-neutral', mood4: 'bedtime', mood5: 'sentiment-dissatisfied',
};
// Google няма морски животни, плувна шапка и очила → Microsoft Fluent
const FLUENT = { frog: 'frog', fish: 'fish', octopus: 'octopus', turtle: 'turtle', dolphin: 'dolphin', shark: 'shark', whale: 'spouting-whale', cap: 'billed-cap', goggles: 'goggles', diploma: 'scroll', bear: 'teddy-bear' };
// Нарисувани за сайта, в същия стил (24×24)
const OWN = {
  swimcap: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16.6C3 9.6 7.4 5 13 5s8.4 4.300 8.400 9c0 1.500-.700 2.300-2.200 2.500L4.700 18.400C3.600 18.500 3 17.800 3 16.600z"/><path d="M7.200 13.400c1.200-1.200 2.400-1.200 3.500-.300s2.300.900 3.500-.300 2.300-1.100 3.300-.300"/></g>',
  ladder: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M8 16V5.5a2.5 2.5 0 0 1 5 0M16 16V5.5a2.5 2.5 0 0 1 5 0M8 8.5h8M8 12.5h8"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M2 20c1.7 0 1.7-1 3.3-1s1.7 1 3.4 1 1.6-1 3.3-1 1.7 1 3.3 1 1.7-1 3.4-1 1.6 1 3.3 1"/>',
  back: '<circle cx="6.2" cy="11.4" r="2.3" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M20.5 14.2 10.6 13 7.4 5.2 3.2 4"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M2 20c1.7 0 1.7-1 3.3-1s1.7 1 3.4 1 1.6-1 3.3-1 1.7 1 3.3 1 1.7-1 3.4-1 1.6 1 3.3 1"/>',
  board: '<rect x="1.8" y="11.6" width="8" height="3.4" rx="1.7" fill="currentColor" transform="rotate(-8 5.8 13.3)"/><circle cx="12" cy="8.2" r="2.3" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="m9.4 11.8 4.4.4 7.4 2.4"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M2 20c1.7 0 1.7-1 3.3-1s1.7 1 3.4 1 1.6-1 3.3-1 1.7 1 3.3 1 1.7-1 3.4-1 1.6 1 3.3 1"/>',
};

const out = {};
const take = (s, name) => {
  const i = s.icons[name + '-rounded'] || s.icons[name];
  if (!i) throw new Error('Няма икона ' + name);
  return [i.width || s.width || s.info?.height || 24, i.body];
};
for (const [k, n] of Object.entries(GOOGLE)) out[k] = take(G, n);
for (const [k, n] of Object.entries(FLUENT)) out[k] = take(F, n);
for (const [k, b] of Object.entries(OWN)) out[k] = [24, b];

writeFileSync(join(root, 'js/icons.js'), `/* ГЕНЕРИРАН ФАЙЛ (tools/build-icons.mjs), не го редактирай на ръка.
   Google Material Symbols, Apache License 2.0: https://github.com/google/material-design-icons
   Животните, шапката, очилата, грамотата и мечето: Microsoft Fluent Emoji, MIT: https://github.com/microsoft/fluentui-emoji */
window.SWS_ICONS = ${JSON.stringify(out).replace(/\],"/g, '],\n"')};
`);
console.log(Object.keys(out).length + ' икони → js/icons.js');
