# Weather Window

Tells you when a good window opens for an outdoor activity, instead of just showing a forecast.

**Live app: https://krugou.github.io/weather-window/**

- Activities: aurora watching, yard work, bike commute, running, stargazing, plus your own
- Each has editable conditions: cloud, wind, rain, wet ground, temperature, darkness, Kp, hours of day
- A live sky drawn from the forecast; drag the slider to see the next 72 hours
- A 72-hour timeline for each activity
- Browser notifications when a window is about to open
- Calendar (`.ics`) export
- Data from [Open-Meteo](https://open-meteo.com/) and [NOAA SWPC](https://www.swpc.noaa.gov/). No account or API key.

## Limits

- Notifications only arrive while the page is open. A static site cannot wake a closed browser.
- The aurora threshold is a rough estimate from geomagnetic latitude.

## Development

```sh
npm test
python -m http.server 8000
```
