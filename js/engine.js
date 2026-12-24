// Pure logic: no DOM, no network. Covered by tests/engine.test.mjs.
export const HOUR = 3600;
const RAD = Math.PI / 180;

/** Sun altitude in degrees (low-precision formula, good to about 0.5°). */
export function sunAltitude(unix, lat, lon) {
  const d = unix / 86400 - 10957.5; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const lmst = (280.46061837 + 360.98564736629 * d + lon) * RAD;
  return Math.asin(
    Math.sin(lat * RAD) * Math.sin(dec) +
      Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(lmst - ra),
  ) / RAD;
}

/** Geomagnetic latitude from a centred-dipole approximation. */
export function magneticLatitude(lat, lon) {
  const pLat = 80.8 * RAD;
  const pLon = -72.7 * RAD;
  return Math.asin(
    Math.sin(lat * RAD) * Math.sin(pLat) +
      Math.cos(lat * RAD) * Math.cos(pLat) * Math.cos(lon * RAD - pLon),
  ) / RAD;
}

/** Rough Kp needed to see aurora from a location. An estimate, not a promise. */
export function requiredKp(lat, lon) {
  const kp = (66.5 - Math.abs(magneticLatitude(lat, lon))) / 2;
  return Math.round(Math.min(9, Math.max(1, kp)) * 10) / 10;
}

/** NOAA rows are 3-hour bins with a UTC time_tag that has no zone suffix. */
export function parseKp(rows) {
  return rows
    .map((r) => ({ start: Date.parse(`${r.time_tag}Z`) / 1000, kp: Number(r.kp) }))
    .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.kp));
}

export function kpAt(bins, unix) {
  const bin = bins.find((b) => unix >= b.start && unix < b.start + 3 * HOUR);
  return bin ? bin.kp : null;
}

/**
 * Turns an Open-Meteo response (timeformat=unixtime) into one record per hour.
 * Precipitation values describe the preceding hour, so hour t reads index t+1.
 */
export function buildHours(forecast, kpBins = []) {
  const h = forecast.hourly;
  const { latitude: lat, longitude: lon, utc_offset_seconds: offset = 0 } = forecast;
  const out = [];
  for (let i = 0; i < h.time.length - 1; i++) {
    const time = h.time[i];
    const local = new Date((time + offset) * 1000);
    let recentRain = 0;
    for (let j = Math.max(0, i - 5); j <= i; j++) recentRain += h.precipitation[j] ?? 0;
    out.push({
      time,
      localHour: local.getUTCHours(),
      weekday: local.getUTCDay(),
      temp: h.temperature_2m[i],
      cloud: h.cloud_cover[i],
      wind: h.wind_speed_10m[i],
      gust: h.wind_gusts_10m[i],
      rain: h.precipitation[i + 1],
      rainProb: h.precipitation_probability[i + 1],
      recentRain,
      sun: sunAltitude(time + HOUR / 2, lat, lon),
      kp: kpAt(kpBins, time),
    });
  }
  return out;
}

const has = (v) => v !== undefined && v !== null && v !== '';
const known = (v) => v !== undefined && v !== null;

/** Each rule: [option key, label, test(hour, limit)]. Missing data never passes. */
const RULES = [
  ['maxCloud', 'too cloudy', (h, v) => known(h.cloud) && h.cloud <= v],
  ['maxWind', 'too windy', (h, v) => known(h.wind) && h.wind <= v],
  ['maxGust', 'gusts too strong', (h, v) => known(h.gust) && h.gust <= v],
  ['maxRain', 'rain or snow', (h, v) => known(h.rain) && h.rain <= v],
  ['maxRainProb', 'rain too likely', (h, v) => !known(h.rainProb) || h.rainProb <= v],
  ['maxRecentRain', 'ground still wet', (h, v) => h.recentRain <= v],
  ['minTemp', 'too cold', (h, v) => known(h.temp) && h.temp >= v],
  ['maxTemp', 'too warm', (h, v) => known(h.temp) && h.temp <= v],
  ['maxSun', 'not dark enough', (h, v) => h.sun <= v],
  ['minSun', 'no daylight', (h, v) => h.sun >= v],
  ['minKp', 'aurora activity too low', (h, v) => known(h.kp) && h.kp >= v],
];

/** "7-9, 16-18" -> set of local hours. End is exclusive. Empty means any hour. */
export function parseHourRanges(text) {
  const set = new Set();
  for (const part of String(text ?? '').split(',')) {
    const m = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    if (!m) continue;
    const from = Number(m[1]) % 24;
    const to = Number(m[2]) % 24;
    for (let x = from; x !== to; x = (x + 1) % 24) set.add(x);
  }
  return set;
}

export function failures(hour, rules) {
  const failed = RULES.filter(([key, , test]) => has(rules[key]) && !test(hour, Number(rules[key])))
    .map(([, label]) => label);
  const hours = parseHourRanges(rules.hours);
  if (hours.size && !hours.has(hour.localHour)) failed.push('outside your hours');
  if (rules.weekdaysOnly && (hour.weekday === 0 || hour.weekday === 6)) failed.push('weekend');
  return failed;
}

/** Contiguous runs of passing hours, at least minHours long, from now to the horizon. */
export function findWindows(hours, rules, now, horizonHours = 72) {
  const windows = [];
  let run = [];
  const flush = () => {
    if (run.length >= (Number(rules.minHours) || 1)) {
      windows.push({ start: run[0].time, end: run[run.length - 1].time + HOUR, hours: run });
    }
    run = [];
  };
  for (const hour of hours) {
    if (hour.time + HOUR <= now || hour.time >= now + horizonHours * HOUR) continue;
    if (failures(hour, rules).length) flush();
    else run.push(hour);
  }
  flush();
  return windows;
}

/** Most common reasons hours fail, ignoring the user's own time restrictions. */
export function blockers(hours, rules, now, horizonHours = 72) {
  const counts = new Map();
  for (const hour of hours) {
    if (hour.time + HOUR <= now || hour.time >= now + horizonHours * HOUR) continue;
    const failed = failures(hour, rules);
    if (failed.includes('outside your hours') || failed.includes('weekend')) continue;
    for (const f of failed) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label]) => label);
}

/**
 * Windows worth a notification: starting within leadHours and not overlapping one
 * already announced for the same activity (forecast edges shift between refreshes).
 */
export function newAlerts(activityId, windows, sent, now, leadHours) {
  return windows.filter(
    (w) =>
      w.start <= now + leadHours * HOUR &&
      !sent.some((s) => s.id === activityId && w.start < s.end && w.end > s.start),
  );
}

const icsTime = (unix) => new Date(unix * 1000).toISOString().replace(/[-:]|\.\d{3}/g, '');
const icsText = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

export function toIcs(name, place, window, now) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//weather-window//EN',
    'BEGIN:VEVENT',
    `UID:${window.start}-${encodeURIComponent(name)}@weather-window`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(window.start)}`,
    `DTEND:${icsTime(window.end)}`,
    `SUMMARY:${icsText(`${name} window`)}`,
    `LOCATION:${icsText(place)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
