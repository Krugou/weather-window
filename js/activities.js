/** Default activities. Users can edit, disable, add and remove them in the app. */
export function defaultActivities(auroraKp) {
  return [
    { id: 'aurora', name: 'Aurora watching', icon: '🌌', enabled: true, leadHours: 3,
      rules: { minHours: 1, maxSun: -8, maxCloud: 35, maxWind: 6, maxRain: 0.1, minKp: auroraKp } },
    { id: 'yard', name: 'Yard work', icon: '🌿', enabled: true, leadHours: 24,
      rules: { minHours: 3, minSun: 0, maxRain: 0.1, maxRainProb: 30, maxRecentRain: 1, maxWind: 8, minTemp: 5 } },
    { id: 'commute', name: 'Bike commute', icon: '🚲', enabled: true, leadHours: 12,
      rules: { minHours: 1, hours: '7-9, 16-18', weekdaysOnly: true, maxRain: 0.2, maxRainProb: 40, maxWind: 8, maxGust: 14, minTemp: -5 } },
    { id: 'run', name: 'Running', icon: '🏃', enabled: true, leadHours: 3,
      rules: { minHours: 1, hours: '6-22', maxRain: 0.2, maxRainProb: 40, maxWind: 8, minTemp: -12, maxTemp: 22 } },
    { id: 'stars', name: 'Stargazing', icon: '✨', enabled: false, leadHours: 6,
      rules: { minHours: 2, maxSun: -12, maxCloud: 20, maxWind: 7, maxRain: 0 } },
  ];
}

/** Editable fields: [key, label, input type]. An empty field means "no limit". */
export const FIELDS = [
  ['minHours', 'Shortest window (h)', 'number'],
  ['hours', 'Only these hours (e.g. 7-9, 16-18)', 'text'],
  ['maxCloud', 'Max cloud cover (%)', 'number'],
  ['maxWind', 'Max wind (m/s)', 'number'],
  ['maxGust', 'Max gust (m/s)', 'number'],
  ['maxRain', 'Max precipitation (mm/h)', 'number'],
  ['maxRainProb', 'Max chance of rain (%)', 'number'],
  ['maxRecentRain', 'Max rain in last 6 h (mm)', 'number'],
  ['minTemp', 'Min temperature (°C)', 'number'],
  ['maxTemp', 'Max temperature (°C)', 'number'],
  ['maxSun', 'Sun at most (° altitude)', 'number'],
  ['minSun', 'Sun at least (° altitude)', 'number'],
  ['minKp', 'Min Kp index', 'number'],
  ['weekdaysOnly', 'Weekdays only', 'checkbox'],
];
