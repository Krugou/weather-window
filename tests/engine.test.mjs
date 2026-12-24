import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, sunAltitude, requiredKp, parseKp, kpAt, buildHours, failures, findWindows, newAlerts, parseHourRanges, toIcs } from '../js/engine.js';

const T = Date.parse('2026-06-21T00:00:00Z') / 1000;
const hour = (i, extra = {}) => ({ time: T + i * HOUR, localHour: i % 24, weekday: 1, temp: 10, cloud: 0, wind: 2, gust: 4, rain: 0, rainProb: 0, recentRain: 0, sun: 20, kp: 3, ...extra });

test('sun is high at midsummer noon and below the horizon at midnight', () => {
  assert.ok(sunAltitude(T + 10 * HOUR, 60.17, 24.94) > 50);
  assert.ok(sunAltitude(T + 22 * HOUR, 60.17, 24.94) < 0);
});

test('aurora needs less Kp further north', () => {
  assert.ok(requiredKp(66.5, 25.7) < requiredKp(60.17, 24.94));
  assert.equal(requiredKp(0, 0), 9);
});

test('NOAA time tags are read as UTC 3-hour bins', () => {
  const bins = parseKp([{ time_tag: '2026-06-21T03:00:00', kp: 4.33 }]);
  assert.equal(kpAt(bins, T + 5 * HOUR), 4.33);
  assert.equal(kpAt(bins, T + 6 * HOUR), null);
});

test('precipitation is taken from the following timestamp', () => {
  const n = [1, 2];
  const [first] = buildHours({ latitude: 60, longitude: 25, utc_offset_seconds: 7200, hourly: {
    time: [T, T + HOUR], temperature_2m: n, cloud_cover: n, wind_speed_10m: n, wind_gusts_10m: n,
    precipitation: [0, 3], precipitation_probability: [0, 90] } });
  assert.deepEqual([first.rain, first.rainProb, first.localHour], [3, 90, 2]);
});

test('windows are contiguous, long enough and not in the past', () => {
  const hours = [hour(0), hour(1), hour(2, { wind: 20 }), hour(3), hour(4, { wind: 20 }), hour(5), hour(6), hour(7)];
  const found = findWindows(hours, { maxWind: 8, minHours: 2 }, T + HOUR);
  assert.deepEqual(found.map((w) => [(w.start - T) / HOUR, (w.end - T) / HOUR]), [[5, 8]]);
});

test('missing data fails a rule, blank rules are ignored', () => {
  assert.deepEqual(failures(hour(0, { kp: null }), { minKp: 3 }), ['aurora activity too low']);
  assert.deepEqual(failures(hour(0, { cloud: 100 }), { maxCloud: '' }), []);
});

test('hour ranges may wrap past midnight', () => {
  assert.deepEqual([...parseHourRanges('22-2')], [22, 23, 0, 1]);
});

test('a window is announced once even if its edges move', () => {
  const windows = [{ start: T + HOUR, end: T + 4 * HOUR }];
  assert.equal(newAlerts('a', windows, [], T, 3).length, 1);
  assert.equal(newAlerts('a', windows, [{ id: 'a', start: T + 2 * HOUR, end: T + 3 * HOUR }], T, 3).length, 0);
  assert.equal(newAlerts('a', windows, [], T, 0).length, 0);
});

test('calendar export escapes text and uses UTC stamps', () => {
  const ics = toIcs('Run, easy', 'A;B', { start: T, end: T + HOUR }, T);
  assert.match(ics, /DTSTART:20260621T000000Z/);
  assert.match(ics, /SUMMARY:Run\\, easy window/);
  assert.match(ics, /LOCATION:A\\;B/);
});
