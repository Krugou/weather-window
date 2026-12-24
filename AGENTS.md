# AGENTS.md

## Git workflow
- **Always push to `main`.** Commit directly on `main` and push; do not create feature branches or pull requests.
- Run `npm test` before pushing. GitHub Pages deploys `main` (repository root), so a push goes live.

## Project
- Static site: plain HTML, CSS and ES modules. No build step, no dependencies, no API keys.
- `js/engine.js` holds the pure logic and is covered by `tests/`. `js/app.js` handles the DOM and network. `js/sky.js` draws the animated hero sky.
- Use relative URLs: the site is served from `/weather-window/`.
- When adding a file the app loads, add it to `SHELL` in `sw.js`.
