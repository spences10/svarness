// Model-written views for the page. Each view runs in a sandboxed frame (see
// frame/): one script, the prebuilt frame runtime followed by the view
// compiled and linked against it. Nothing here is imported by the page.
import { component_source, validate_template } from '@svarness/views';
import { link_view } from '@svarness/views/link';
import { createHash } from 'node:crypto';
import { initSync, parse } from 'es-module-lexer';
import { compile } from 'svelte/compiler';
import { build_frame_runtime } from './build.ts';
import { frame_modules, frame_start } from './frame/modules.ts';
import { invalid_view_template_text } from '@svarness/view';

const max_bundles = 32;

// The id the page and the server use for a view: the template's SHA-256.
export const view_hash = (template: string) =>
	createHash('sha256').update(template).digest('hex');

export const view_hash_pattern = /^[0-9a-f]{64}$/;

// Built once per process; a failed build is retried next time.
let frame_runtime: Promise<string> | undefined;

function runtime(): Promise<string> {
	if (!frame_runtime) {
		frame_runtime = build_frame_runtime();
		frame_runtime.catch(() => (frame_runtime = undefined));
	}

	return frame_runtime;
}

const default_export = /^export default function ([\w$]+)\(/m;

// The view as a script that hands its component to the frame runtime.
export function view_script(source: string): string {
	const code = link_view(
		compile(source, {
			filename: 'view.svelte',
			generate: 'client',
			css: 'external',
			dev: false,
		}).js.code,
		frame_modules,
	);

	const name = default_export.exec(code)?.[1];

	if (!name) throw new Error('View build failed: no component.');
	const body = code.replace(default_export, 'function $1(');

	initSync();

	if (parse(body)[1].length)
		throw new Error('View build failed: unexpected export.');

	return `(() => {\n${body}\nglobalThis[Symbol.for(${JSON.stringify(frame_start)})](${name});\n})();\n`;
}

// Why a template is not valid, or undefined when it is.
export function template_error(template: string) {
	const checked = validate_template(template);

	return checked.ok
		? undefined
		: invalid_view_template_text(checked.errors[0]);
}

// One script with the svelte runtime, @svarness/ui and the page's primitives in
// it and no imports. Throws if the template is not valid.
export async function build_view(template: string): Promise<string> {
	const invalid = template_error(template);

	if (invalid) throw new Error(invalid);
	const script = view_script(component_source(template));

	return `${await runtime()}\n${script}`;
}

// Bundles by template hash, the least recently used dropped past 32. A failed
// build is not kept.
export class ViewBundles {
	#cache = new Map<string, Promise<string>>();
	#build: (template: string) => Promise<string>;

	constructor(
		build: (template: string) => Promise<string> = build_view,
	) {
		this.#build = build;
	}

	get(hash: string, template: string): Promise<string> {
		let found = this.#cache.get(hash);

		if (found) this.#cache.delete(hash);
		else {
			found = this.#build(template);
			found.catch(() => this.#cache.delete(hash));
		}

		this.#cache.set(hash, found);

		while (this.#cache.size > max_bundles)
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

const base_css = [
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
<style>${base_css}</style>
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
