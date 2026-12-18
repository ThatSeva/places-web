// Opening hours in OpenStreetMap's "opening_hours" format, e.g.
//   "Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off"      "24/7"      "Mo-Su 12:00-16:00,20:00-24:00"
// This reads the common forms. Anything fancier (months, week numbers, sunrise, comments...) is NOT
// guessed at: parseHours() returns null and the caller shows the original text instead.
// Public-holiday rules (PH) are skipped, because they cannot be evaluated here; `holidays` says so.
// All times are read as clock times at the place; "open now" compares with this device's clock.

import { t } from './i18n.js';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];   // also the keys of their translations
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const ITEM = `(?:${DAY}(?:\\s*-\\s*${DAY})?|PH)`;
const DAY_LIST = new RegExp(`^(${ITEM}(?:\\s*,\\s*${ITEM})*)\\s*`);
const SPAN = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/;

export function parseHours(text) {
  const src = (text || '').trim();
  if (!src) return null;
  if (/^24\/7$/i.test(src)) return { days: DAYS.map(() => [[0, 1440]]), holidays: false, always: true };

  const days = DAYS.map(() => []);
  let holidays = false, applied = false;
  for (const raw of src.split(';')) {
    let rest = raw.trim();
    if (!rest) continue;
    let target = DAYS.map((_, i) => i);
    const lead = rest.match(DAY_LIST);
    if (lead) {
      rest = rest.slice(lead[0].length).trim();
      target = [];
      for (const item of lead[1].split(',').map((x) => x.trim())) {
        if (item === 'PH') { holidays = true; continue; }
        const [a, b = a] = item.split('-').map((x) => DAYS.indexOf(x.trim()));
        for (let i = a; ; i = (i + 1) % 7) { target.push(i); if (i === b) break; }   // "Fr-Mo" wraps around the week
      }
      if (!target.length) continue;      // a rule that only concerns public holidays
    }
    let spans;
    if (/^(off|closed)$/i.test(rest)) spans = [];
    else {
      spans = [];
      for (const part of rest.split(',').map((x) => x.trim())) {
        const m = part.match(SPAN);
        if (!m) return null;             // something we do not understand: do not guess
        const start = +m[1] * 60 + +m[2];
        let end = +m[3] * 60 + +m[4];
        if (+m[1] > 24 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) return null;
        if (end <= start) end += 1440;   // runs past midnight
        spans.push([start, end]);
      }
      if (!spans.length) return null;
    }
    for (const d of target) days[d] = spans;   // a later rule replaces earlier ones for the same day
    applied = true;
  }
  return applied ? { days, holidays, always: false } : null;
}

const pad = (n) => String(n).padStart(2, '0');
function clock(minutes) {
  if (minutes === 1440) return '24:00';
  const m = minutes >= 1440 ? minutes - 1440 : minutes;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

// { open: true, until: '18:00' | null }  or  { open: false, next: { inDays, at: '09:00', day: 'Mon' } | null }
export function statusAt(parsed, date = new Date()) {
  const d = (date.getDay() + 6) % 7;
  const m = date.getHours() * 60 + date.getMinutes();
  if (parsed.always) return { open: true, until: null };
  for (const [s, e] of parsed.days[d]) if (m >= s && m < e) return { open: true, until: clock(e) };
  for (const [s, e] of parsed.days[(d + 6) % 7]) if (e > 1440 && m < e - 1440) return { open: true, until: clock(e) };
  for (let ahead = 0; ahead <= 7; ahead++) {
    const day = (d + ahead) % 7;
    const next = parsed.days[day].map(([s]) => s).filter((s) => ahead > 0 || s > m).sort((a, b) => a - b)[0];
    if (next !== undefined) return { open: false, next: { inDays: ahead, at: clock(next), day } };
  }
  return { open: false, next: null };
}

export function describeStatus(status) {
  if (status.open) return status.until ? t('Open until {time}', { time: status.until }) : t('Open 24 hours');
  if (!status.next) return t('Closed');
  const { inDays, at, day } = status.next;
  if (inDays === 0) return t('Opens today at {time}', { time: at });
  if (inDays === 1) return t('Opens tomorrow at {time}', { time: at });
  return t('Opens {day} at {time}', { day: t('day-long:' + SHORT[day]), time: at });
}

// [{ days: 'Mon-Fri', text: '09:00-18:00' }, { days: 'Sat', text: '10:00-14:00' }, { days: 'Sun', text: 'Closed' }]
export function weeklyLines(parsed) {
  if (parsed.always) return [{ days: t('Every day'), text: t('Open 24 hours') }];
  const texts = parsed.days.map((spans) => (spans.length ? spans.map(([s, e]) => `${clock(s)}\u2013${clock(e)}`).join(', ') : t('Closed')));
  const lines = [];
  for (let i = 0; i < 7; i++) {
    const last = lines[lines.length - 1];
    if (last && last.text === texts[i]) last.to = i; else lines.push({ from: i, to: i, text: texts[i] });
  }
  return lines.map((l) => ({ days: l.from === l.to ? t(SHORT[l.from]) : `${t(SHORT[l.from])}\u2013${t(SHORT[l.to])}`, text: l.text }));
}
