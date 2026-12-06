// Model-written views for the page. Each view is bundled on its own and runs
// in a sandboxed frame (see frame/). Nothing here is imported by the page.
import { component_source, validate_template } from '@sth/views';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';
import { svelte_plugin } from './build';

const entry = fileURLToPath(
	new URL('./frame/main.ts', import.meta.url),
);
const VIEW_SRC = dirname(
	fileURLToPath(import.meta.resolve('@sth/view')),
);
const MAX_BUNDLES = 32;

// The id the page and the server use for a view: the template's SHA-256.
export const view_hash = (template: string) =>
	createHash('sha256').update(template).digest('hex');
export const VIEW_HASH = /^[0-9a-f]{64}$/;

// The view's module, compiled from a template that was just validated.
function view_plugin(source: string): Bun.BunPlugin {
	return {
		name: 'sth-view',
		setup(build) {
			build.onResolve({ filter: /^sth:view$/ }, () => ({
				path: fileURLToPath(
					new URL('./frame/view.svelte', import.meta.url),
				),
			}));
			// The frame needs four helpers from @sth/view; its index also
			// loads the syntax highlighter and every theme.
			build.onResolve({ filter: /^@sth\/view$/ }, () => ({
				path: join(VIEW_SRC, '__frame__.ts'),
			}));
			build.onLoad({ filter: /[\\/]__frame__\.ts$/ }, () => ({
				contents: [
					`export { bar, sparkline } from './bars';`,
					`export { safe_href } from './format';`,
					`export { css_theme } from './theme';`,
				].join('\n'),
				loader: 'ts',
			}));
			build.onLoad(
				{ filter: /[\\/]frame[\\/]view\.svelte$/ },
				() => ({
					contents: compile(source, {
						filename: 'view.svelte',
						generate: 'client',
						css: 'external',
						dev: false,
					}).js.code,
					loader: 'js',
				}),
			);
		},
	};
}

// One script with the svelte runtime, @sth/ui and the page's primitives in
// it and no imports. Throws if the template is not valid.
export async function build_view(template: string): Promise<string> {
	const checked = validate_template(template);
	if (!checked.ok)
		throw new Error(`Invalid view template: ${checked.errors[0]}`);
	const source = component_source(template);
	const result = await Bun.build({
		entrypoints: [entry],
		target: 'browser',
		format: 'iife',
		minify: true,
		plugins: [view_plugin(source), svelte_plugin],
	});
	if (!result.success || !result.outputs.length)
		throw new Error(
			result.logs
				.map((log) => log.message)
				.join('\n')
				.slice(0, 2000) || 'View build failed.',
		);
	const js = result.outputs.find((o) => o.kind === 'entry-point');
	return (js ?? result.outputs[0]).text();
}

// Bundles by template hash, the least recently used dropped past 32. A failed
// build is not kept.
export class ViewBundles {
	#cache = new Map<string, Promise<string>>();
	constructor(private build = build_view) {}
	get(hash: string, template: string): Promise<string> {
		let found = this.#cache.get(hash);
		if (found) this.#cache.delete(hash);
		else {
			found = this.build(template);
			found.catch(() => this.#cache.delete(hash));
		}
		this.#cache.set(hash, found);
		while (this.#cache.size > MAX_BUNDLES)
			this.#cache.delete(this.#cache.keys().next().value!);
		return found;
	}
	get size() {
		return this.#cache.size;
	}
}

// `</script` and `<!--` would end or change the inline script; `\x3C` reads as
// `<` in strings, template literals and regular expressions, and is a syntax
// error anywhere else, so the script fails rather than escapes.
export const inline_script = (bundle: string) =>
	bundle.replace(/<(?=\/script|!--)/gi, '\\x3C');

const BASE_CSS = [
	'html{color-scheme:dark light}',
	'body{margin:0;background:transparent;color:var(--text);font:14px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
	'a{color:var(--link,var(--accent))}',
	'.warn{color:var(--warning)}',
].join('');

// The frame's document: its CSP (also sent as a header with the sandbox),
// base styles and the bundle inline. The only script allowed is that bundle,
// by hash; nothing may be fetched, framed or submitted.
export function frame_document(bundle: string): {
	html: string;
	csp: string;
} {
	const script = inline_script(bundle);
	const sha = createHash('sha256').update(script).digest('base64');
	const policy = `default-src 'none'; script-src 'sha256-${sha}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;
	const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<style>${BASE_CSS}</style>
</head>
<body>
<script>${script}</script>
</body>
</html>
`;
	return {
		html,
		csp: `${policy}; frame-ancestors 'self'; sandbox allow-scripts`,
	};
}
