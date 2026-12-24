import { HOUR, buildHours, parseKp, requiredKp, findWindows, failures, blockers, newAlerts, toIcs } from './engine.js';
import { defaultActivities, FIELDS } from './activities.js';
import { createSky } from './sky.js';

const STORE = 'weather-window:v1';
const REFRESH_MS = 15 * 60 * 1000;
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const KP = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';

const $ = (id) => document.getElementById(id);
const state = load();
let data = null; // { hours, timezone, updated, kpOk }
let loadSeq = 0;
let scrubTime = null; // hour picked on the slider; null follows the current hour
const sky = createSky($('sky'));

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && Array.isArray(saved.activities)) return { sent: [], ...saved };
  } catch { /* corrupted or blocked storage: start fresh */ }
  return { place: null, activities: null, sent: [] };
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode */ }
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

function status(text) { $('status').textContent = text; }

const fmt = (unix, opts) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: data.timezone, hourCycle: 'h23', ...opts }).format(unix * 1000);
const clock = (unix) => fmt(unix, { hour: '2-digit', minute: '2-digit' });
const day = (unix) => fmt(unix, { weekday: 'short', day: 'numeric', month: 'short' });
const range = (w) => `${day(w.start)} ${clock(w.start)}–${day(w.start) === day(w.end) ? '' : `${day(w.end)} `}${clock(w.end)}`;

function setPlace(place) {
  state.place = place;
  const kp = requiredKp(place.lat, place.lon);
  if (!state.activities) state.activities = defaultActivities(kp);
  else {
    const aurora = state.activities.find((a) => a.id === 'aurora');
    if (aurora) aurora.rules.minKp = kp;
  }
  state.sent = [];
  data = null;
  scrubTime = null;
  save();
  render();
  refresh();
}

async function refresh() {
  if (!state.place) return;
  const seq = ++loadSeq;
  const { lat, lon } = state.place;
  status('Checking the forecast…');
  const query = new URLSearchParams({
    latitude: lat, longitude: lon,
    hourly: 'temperature_2m,precipitation_probability,precipitation,cloud_cover,wind_speed_10m,wind_gusts_10m',
    wind_speed_unit: 'ms', timeformat: 'unixtime', timezone: 'auto', past_days: 1, forecast_days: 4,
  });
  try {
    const [forecast, kpRows] = await Promise.all([
      getJson(`${FORECAST}?${query}`),
      getJson(KP).catch(() => null),
    ]);
    if (seq !== loadSeq) return; // a newer location or refresh superseded this one
    data = {
      hours: buildHours(forecast, kpRows ? parseKp(kpRows) : []),
      timezone: forecast.timezone,
      updated: Date.now() / 1000,
      kpOk: Boolean(kpRows),
    };
    status(`Updated ${clock(data.updated)} (local time of the place).${data.kpOk ? '' : ' Aurora data is unavailable right now.'}`);
    render();
    await alertNewWindows();
  } catch (err) {
    if (seq === loadSeq) status(`Could not load the forecast: ${err.message}. ${data ? 'Showing the last result.' : 'Try again shortly.'}`);
  }
}

async function alertNewWindows() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const now = Date.now() / 1000;
  state.sent = state.sent.filter((s) => s.end > now);
  for (const activity of state.activities.filter((a) => a.enabled)) {
    const windows = findWindows(data.hours, activity.rules, now);
    for (const w of newAlerts(activity.id, windows, state.sent, now, activity.leadHours)) {
      const shown = await notify(
        `${activity.icon} ${activity.name}: window ${w.start <= now ? 'open now' : 'coming up'}`,
        `${range(w)} in ${state.place.name}`,
        `${activity.id}-${w.start}`,
      );
      if (shown) state.sent.push({ id: activity.id, start: w.start, end: w.end });
    }
  }
  save();
}

async function notify(title, body, tag) {
  const options = { body, tag, icon: 'icon.svg' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg?.active) await reg.showNotification(title, options);
    else new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

function download(activity, w) {
  const blob = new Blob([toIcs(activity.name, state.place.name, w, Math.floor(Date.now() / 1000))], { type: 'text/calendar' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `${activity.id}-window.ics` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function summary(w) {
  const avg = (key) => w.hours.reduce((s, h) => s + (h[key] ?? 0), 0) / w.hours.length;
  const kp = Math.max(...w.hours.map((h) => h.kp ?? 0));
  return `${Math.round(avg('temp'))} °C · wind ${avg('wind').toFixed(1)} m/s · cloud ${Math.round(avg('cloud'))} %${kp ? ` · Kp ${w.hours.length > 1 ? 'up to ' : ''}${kp.toFixed(1)}` : ''}`;
}

const upcoming = (now) => data.hours.filter((h) => h.time + HOUR > now && h.time < now + 72 * HOUR);

function duration(seconds) {
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 10 && min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

function renderHero() {
  $('scrub').hidden = !data;
  if (!data) {
    $('headline').textContent = state.place ? `Reading the sky over ${state.place.name}…` : 'Know when to step outside.';
    $('subline').textContent = 'A heads-up when conditions fit what you want to do.';
    return;
  }
  const now = Date.now() / 1000;
  const next = state.activities
    .filter((a) => a.enabled)
    .flatMap((a) => findWindows(data.hours, a.rules, now).slice(0, 1).map((w) => ({ a, w })))
    .sort((x, y) => Math.max(x.w.start, now) - Math.max(y.w.start, now))[0];
  if (!next) {
    $('headline').textContent = 'No windows in the next 72 hours.';
    $('subline').textContent = 'Still watching. Loosen a condition below to see more.';
  } else if (next.w.start <= now) {
    $('headline').textContent = `${next.a.name}: go now.`;
    $('subline').textContent = `The window closes in ${duration(next.w.end - now)}, at ${clock(next.w.end)}.`;
  } else {
    $('headline').textContent = `${next.a.name} in ${duration(next.w.start - now)}.`;
    $('subline').textContent = range(next.w);
  }
  renderSky();
}

function renderSky() {
  const hours = upcoming(Date.now() / 1000);
  if (!hours.length) return;
  const index = Math.max(0, hours.findIndex((h) => h.time === scrubTime));
  const hour = hours[index];
  $('hour').max = hours.length - 1;
  $('hour').value = index;
  const label = `${index ? `${day(hour.time)} ${clock(hour.time)}` : 'Now'} · ${summary({ hours: [hour] })}`;
  $('hour-label').textContent = label;
  $('hour').setAttribute('aria-valuetext', label);
  sky.show(hour, requiredKp(state.place.lat, state.place.lon));
  for (const cell of document.querySelectorAll('.strip i')) cell.classList.toggle('at', cell.dataset.time === String(hour.time));
}

/** One cell per hour: solid inside a window, faint when it fits but is too short. */
function strip(activity, windows, now) {
  const cells = upcoming(now).map((h, i) => {
    const inside = windows.some((w) => h.time >= w.start && h.time < w.end);
    const failed = inside ? [] : failures(h, activity.rules);
    const cell = el('i', {
      className: `${inside ? 'yes' : failed.length ? '' : 'short'}${i && h.localHour === 0 ? ' midnight' : ''}`,
      title: `${day(h.time)} ${clock(h.time)}: ${inside ? 'good' : failed.join(', ') || 'fits, but too short'}`,
      onclick: () => { scrubTime = h.time; renderSky(); },
    });
    cell.dataset.time = h.time;
    return cell;
  });
  const box = el('div', { className: 'strip' }, ...cells);
  box.setAttribute('aria-hidden', 'true');
  return box;
}

function card(activity) {
  const now = Date.now() / 1000;
  const windows = data && activity.enabled ? findWindows(data.hours, activity.rules, now) : [];
  const first = windows[0];
  let badge = 'Off';
  let tone = 'off';
  if (activity.enabled && !data) badge = 'Waiting';
  else if (activity.enabled && first) {
    const wait = Math.ceil((first.start - now) / HOUR);
    [badge, tone] = first.start <= now ? ['Open now', 'open'] : wait <= activity.leadHours ? [`Within ${wait} h`, 'soon'] : ['Later', 'later'];
  } else if (activity.enabled) [badge, tone] = ['No window', 'none'];

  const list = windows.slice(0, 3).map((w) =>
    el('li', {},
      el('div', {}, el('strong', { textContent: range(w) }), el('span', { textContent: summary(w) })),
      el('button', { type: 'button', className: 'small', textContent: 'Add to calendar', onclick: () => download(activity, w) }),
    ));

  let empty = null;
  if (data && activity.enabled && !first) {
    const why = blockers(data.hours, activity.rules, now);
    empty = el('p', { className: 'muted', textContent: `Nothing in the next 72 h${why.length ? `. Mostly: ${why.join(', ')}.` : '.'}` });
  }

  return el('article', { className: `card ${tone}` },
    el('header', {},
      el('h2', { textContent: `${activity.icon} ${activity.name}` }),
      el('span', { className: 'badge', textContent: badge })),
    data && activity.enabled && strip(activity, windows, now),
    list.length ? el('ul', {}, ...list) : empty,
    editor(activity));
}

const openEditors = new Set();

function editor(activity) {
  const field = (label, type, value, onChange) => {
    const input = el('input', { type, step: 'any' });
    if (type === 'checkbox') input.checked = Boolean(value);
    else input.value = value ?? '';
    input.onchange = () => {
      onChange(type === 'checkbox' ? input.checked : input.value.trim());
      state.sent = state.sent.filter((s) => s.id !== activity.id);
      save();
      render();
      if (data) alertNewWindows();
    };
    return el('label', { className: type }, el('span', { textContent: label }), input);
  };

  const details = el('details', { open: openEditors.has(activity.id) },
    el('summary', { textContent: 'Conditions' }),
    field('Watch this activity', 'checkbox', activity.enabled, (v) => { activity.enabled = v; }),
    field('Name', 'text', activity.name, (v) => { activity.name = v || activity.name; }),
    field('Notify this many hours ahead', 'number', activity.leadHours, (v) => { activity.leadHours = Number(v) || 0; }),
    ...FIELDS.map(([key, label, type]) => field(label, type, activity.rules[key], (v) => { activity.rules[key] = v; })),
    el('button', {
      type: 'button', className: 'small danger', textContent: 'Remove activity',
      onclick: () => {
        state.activities = state.activities.filter((a) => a !== activity);
        save();
        render();
      },
    }));
  details.ontoggle = () => openEditors[details.open ? 'add' : 'delete'](activity.id);
  return details;
}

function render() {
  const ready = Boolean(state.place);
  $('welcome').hidden = ready;
  $('tools').hidden = !ready;
  $('place-name').textContent = ready ? state.place.name : 'no location yet';
  $('cards').replaceChildren(...(ready ? state.activities.map(card) : []));
  renderHero();
  const supported = 'Notification' in window;
  const granted = supported && Notification.permission === 'granted';
  $('notify').disabled = !supported || Notification.permission === 'denied';
  $('notify').textContent = !supported ? 'Notifications not supported here'
    : granted ? 'Send test notification'
    : Notification.permission === 'denied' ? 'Notifications blocked in browser settings'
    : 'Turn on notifications';
}

$('search').onsubmit = async (event) => {
  event.preventDefault();
  const name = $('city').value.trim();
  if (!name) return;
  $('results').replaceChildren();
  status('Searching…');
  try {
    const found = (await getJson(`${GEOCODE}?${new URLSearchParams({ name, count: 5 })}`)).results ?? [];
    status(found.length ? 'Pick your place.' : `No place found for "${name}".`);
    $('results').replaceChildren(...found.map((r) => {
      const label = [r.name, r.admin1, r.country].filter(Boolean).join(', ');
      return el('li', {}, el('button', {
        type: 'button', textContent: label,
        onclick: () => {
          $('results').replaceChildren();
          $('city').value = '';
          setPlace({ name: r.name, lat: r.latitude, lon: r.longitude });
        },
      }));
    }));
  } catch (err) {
    status(`Search failed: ${err.message}`);
  }
};

$('locate').onclick = () => {
  if (!navigator.geolocation) return status('This browser cannot share a location. Search for a city instead.');
  status('Finding you…');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => setPlace({ name: 'My location', lat: +coords.latitude.toFixed(3), lon: +coords.longitude.toFixed(3) }),
    () => status('Location not shared. Search for a city instead.'),
    { timeout: 10000 },
  );
};

$('notify').onclick = async () => {
  if (Notification.permission !== 'granted') {
    await Notification.requestPermission();
    render();
    if (data) await alertNewWindows();
  } else if (!(await notify('Weather Window', 'Notifications work.', 'test'))) {
    status('The browser would not show a notification.');
  }
};

$('refresh').onclick = refresh;

$('add').onclick = () => {
  const id = `custom-${Date.now()}`;
  state.activities.push({ id, name: 'My activity', icon: '📌', enabled: true, leadHours: 6, rules: { minHours: 2, maxRain: 0.1, maxWind: 8 } });
  openEditors.add(id);
  save();
  render();
};

$('reset').onclick = () => {
  if (!confirm('Replace your activities with the defaults?')) return;
  state.activities = defaultActivities(requiredKp(state.place.lat, state.place.lon));
  state.sent = [];
  save();
  render();
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
$('hour').oninput = () => {
  scrubTime = upcoming(Date.now() / 1000)[$('hour').value]?.time ?? null;
  if ($('hour').value === '0') scrubTime = null;
  renderSky();
};

setInterval(refresh, REFRESH_MS);
setInterval(renderHero, 30000); // keeps the countdown moving
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!data || Date.now() / 1000 - data.updated > REFRESH_MS / 1000)) refresh();
});
render();
refresh();
