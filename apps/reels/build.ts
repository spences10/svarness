/**
 * Builds the stage as static files into the site, which runs each
 * reel in an iframe: the browser twin's own client and stylesheet
 * (@svarness/web/build), and the stage that feeds it a scene.
 *
 *   pnpm run reels:build
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	build_client,
	bundle_script,
	stylesheet,
} from '@svarness/web/build';
import { build_view, frame_document } from '@svarness/web/views';
import { built as out, demo_file } from './serve.ts';
import { template } from './src/scenes/views/template.ts';

const stage = await bundle_script(
	fileURLToPath(new URL('./src/stage/main.ts', import.meta.url)),
	'es',
	[],
);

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

writeFileSync(`${out}stage.js`, stage);

writeFileSync(`${out}app.js`, await build_client());

// The stage scrolls the transcript from code. Hide the scrollbar and
// the seam its scrolling layer would leave when the iframe is scaled.
const stage_css = `
html, body { overflow: hidden; }
.transcript { overflow-y: hidden; }
`;

writeFileSync(`${out}app.css`, (await stylesheet()) + stage_css);

// The browser twin always loads its sandboxed view frames from /views/.
const { html } = frame_document(await build_view(template));

mkdirSync(dirname(demo_file), { recursive: true });

writeFileSync(demo_file, html);

console.log(`Reels: ${out}`);
