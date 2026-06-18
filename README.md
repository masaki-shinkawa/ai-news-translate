# ai-news-translate

Google Apps Script project using clasp with TypeScript, HTML, and CSS sources.

## Structure

- `src/server/Code.ts`: Apps Script server entrypoints.
- `src/client/index.html`: HtmlService template.
- `src/client/index.ts`: Browser-side TypeScript.
- `src/client/styles.css`: Browser-side CSS.
- `src/appsscript.json`: Apps Script manifest copied into `dist`.
- `dist/`: Generated clasp push target.

## Setup

1. Install dependencies: `npm install`
2. Login to clasp: `npm run clasp:login`
3. Create or copy clasp config:
   - New project: `npm run clasp:create`
   - Existing project: copy `.clasp.example.json` to `.clasp.json` and set `scriptId`
4. Build: `npm run build`
5. Push: `npm run clasp:push`

The build step bundles server TypeScript to `dist/Code.js` and injects client CSS/TypeScript into `dist/index.html`.
