import { view_cut_text } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import {
	build_view,
	frame_document,
	inline_script,
	ViewBundles,
} from './views.ts';

test('the inline script cannot end its tag or open a comment', () => {
	const bundle = 'a("</script><img>");b(`<!--`);/* </SCRIPT> */';
	const script = inline_script(bundle);
	expect(script).not.toMatch(/<\/script/i);
	expect(script).not.toContain('<!--');
	// \x3C is `<` inside strings and template literals.
	expect(script).toBe(
		'a("\\x3C/script><img>");b(`\\x3C!--`);/* \\x3C/SCRIPT> */',
	);
});

test('the frame document carries a CSP that allows only its own script', () => {
	const { html, csp } = frame_document('go("</script>")');
	const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
	expect(scripts).toHaveLength(1);

	const sha = createHash('sha256')
		.update(scripts[0][1])
		.digest('base64');

	const meta =
		/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(
			html,
		)?.[1];

	for (const policy of [meta!, csp]) {
		expect(policy).toContain("default-src 'none'");
		expect(policy).toContain(`script-src 'sha256-${sha}'`);
		expect(policy).toContain("style-src 'unsafe-inline'");
		expect(policy).toContain("form-action 'none'");
		expect(policy).not.toMatch(
			/connect-src|img-src|frame-src|unsafe-eval/,
		);
	}

	expect(csp).toContain('sandbox allow-scripts');
	expect(csp).not.toContain('allow-same-origin');
	expect(csp).toContain("frame-ancestors 'self'");
});

test('bundles are cached by template, least recently used first out, failures dropped', async () => {
	const built: string[] = [];
	const template = (key: string | number) => `<Text>${key}</Text>`;

	const calls = (key: string | number) =>
		built.filter((source) => source.includes(template(key)));

	const bundles = new ViewBundles(async (source) => {
		built.push(source);

		if (source.includes(template('bad'))) throw new Error('no');

		return source;
	});

	for (let i = 0; i < 33; i++) await bundles.get(template(i));
	expect(bundles.size).toBe(32);
	await bundles.get(template(1));
	expect(calls(1)).toHaveLength(1);
	await bundles.get(template(0));
	expect(calls(0)).toHaveLength(2);
	await rejects(bundles.get(template('bad')), /no/);
	await setTimeout(0);
	await rejects(bundles.get(template('bad')), /no/);
	expect(calls('bad')).toHaveLength(2);
});

test('build_view refuses an invalid template before compiling', async () => {
	await rejects(build_view('<Cut />'), /<Cut> is not allowed/);
	await rejects(
		build_view('<script>alert(1)</script>'),
		/Invalid view template/,
	);
	await rejects(
		build_view('<Text>{fetch("/x")}</Text>'),
		/Invalid view template/,
	);
});

test('build_view bundles the frame runtime with the compiled view', async () => {
	const script = await build_view('<Text>hello {data.name}</Text>');
	expect(script).toContain('hello');
	expect(script).toContain(view_cut_text);
	expect(script).not.toMatch(/^import /m);
	expect(script).not.toContain('export default');
}, 30_000);
