// Translations. Every visible text in the code is written in English and passed through t(); the Catalan
// dictionary (lang-ca.js) maps those English texts to Catalan. A text with no translation is shown in English.
//   t('Delete "{name}"', { name })      one text, with {placeholders}
//   tn(3, '{n} place', '{n} places')    singular / plural; {n} is the number
// Keys such as 'dir:left' or 'day-long:Mon' are small building blocks; English reads them from EN below.
// tools/check_i18n.py lists any text that has no Catalan translation yet.
import { ca } from './lang-ca.js';

const KEY = 'lang';
export const LANGUAGES = [['ca', 'Català'], ['en', 'English']];

const EN = {
  'dir:left': 'left', 'dir:right': 'right', 'dir:slight left': 'slight left', 'dir:slight right': 'slight right',
  'dir:sharp left': 'sharp left', 'dir:sharp right': 'sharp right', 'dir:straight': 'straight',
  'compass:north': 'north', 'compass:northeast': 'northeast', 'compass:east': 'east', 'compass:southeast': 'southeast',
  'compass:south': 'south', 'compass:southwest': 'southwest', 'compass:west': 'west', 'compass:northwest': 'northwest',
  'day-long:Mon': 'Mon', 'day-long:Tue': 'Tue', 'day-long:Wed': 'Wed', 'day-long:Thu': 'Thu', 'day-long:Fri': 'Fri', 'day-long:Sat': 'Sat', 'day-long:Sun': 'Sun',
};
const DICTIONARIES = { ca, en: EN };

function initial() {
  try { const saved = localStorage.getItem(KEY); if (saved && DICTIONARIES[saved]) return saved; } catch { /* storage blocked or not a browser */ }
  return 'ca';
}
let lang = initial();

export const language = () => lang;
export function setLanguage(next) {
  if (!DICTIONARIES[next]) return;
  lang = next;
  try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
}

const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text);

export function t(text, vars) {
  const found = DICTIONARIES[lang][text];
  return fill(found !== undefined ? found : (EN[text] !== undefined ? EN[text] : text), vars);
}

// keep('text') marks a text that is stored as written (English) and translated only when it is shown.
export const keep = (text) => text;

export function tn(count, one, other, vars) { return t(count === 1 ? one : other, { n: count, ...vars }); }

// Numbers with one decimal, the way the language writes them (1.1 in English, 1,1 in Catalan).
export const decimal = (x) => x.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Texts that sit in index.html: data-i18n="text", data-i18n-placeholder="text", data-i18n-aria-label="text".
export function applyDom(root = document) {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.getAttribute('data-i18n'));
  for (const attr of ['placeholder', 'aria-label', 'title']) {
    for (const el of root.querySelectorAll(`[data-i18n-${attr}]`)) el.setAttribute(attr, t(el.getAttribute(`data-i18n-${attr}`)));
  }
}
