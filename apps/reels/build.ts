/**
 * Builds the stage as static files into the site, which runs each
 * reel in an iframe: the browser twin's own client and stylesheet
 * (@svarness/web/build), and the stage that feeds it a scene.
 *
 *   bun run --filter @svarness/reels build
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build_client, stylesheet } from '@svarness/web/build';

// A folder called `build`: ignored by git (apps/site/.gitignore) and
// by the checks.
const out = fileURLToPath(
	new URL('../site/static/reels/build/', import.meta.url),
);

const stage = await Bun.build({
	entrypoints: [
		fileURLToPath(new URL('./src/stage/main.ts', import.meta.url)),
	],
	target: 'browser',
	format: 'esm',
	minify: true,
});

if (!stage.success)
	throw new Error(stage.logs.map((log) => log.message).join('\n'));

// The stage runs first: it must replace EventSource before the
// client opens its stream. Module scripts run in document order.
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>svarness reel</title>
<link rel="stylesheet" href="app.css">
<script type="module" src="stage.js"></script>
<script type="module" src="app.js"></script>
</head>
<body>
<div id="app"></div>
</body>
</html>
`;

rmSync(out, { recursive: true, force: true });

mkdirSync(out, { recursive: true });

writeFileSync(`${out}index.html`, page);

writeFileSync(`${out}stage.js`, await stage.outputs[0]!.text());

writeFileSync(`${out}app.js`, await build_client());

writeFileSync(`${out}app.css`, await stylesheet());

console.log(`Reels: ${out}`);
