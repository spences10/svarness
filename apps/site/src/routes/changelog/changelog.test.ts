import { site } from '#lib/site.ts';
import source from '$repo/apps/terminal/CHANGELOG.md?raw';
import { render } from 'svelte/server';
import { expect, it } from 'vite-plus/test';
import Page from './+page.svelte';
import { release_notes } from './changelog.server.ts';

it('renders every release in changelog order without Git tags', () => {
	const releases = release_notes(source, '');

	const { body, head } = render(Page, {
		props: { data: { releases } },
	});

	const versions = [...source.matchAll(/^## (\S+)/gm)].map(
		([, version]) => version,
	);

	expect(versions.length).toBeGreaterThan(0);
	expect(
		[...body.matchAll(/<article\b[^>]*\sid="v([^"]+)"/g)].map(
			([, v]) => v,
		),
	).toEqual(versions);
	expect(body).not.toContain('<time');
	expect(body).toContain(`${site.npm}/v/${versions[0]}`);
	expect(body).toContain(`${site.repository}/releases`);
	expect(head).toContain(`${site.url}/changelog`);
});

it('keeps inline code, links changes and shows only matching tag dates', () => {
	const releases = release_notes(
		'## 1.1.0\n\n### Minor Changes\n\n- abc0123: Try\n  `/demo`.\n\n## 1.0.0\n\n- First release.',
		'svarness@1.1.0 2026-12-12\nsvarness@1.0.1 2026-12-10',
	);

	expect(releases.map(({ date }) => date)).toEqual([
		'2026-12-12',
		undefined,
	]);
	expect(releases[0]?.html).toContain('<code>/demo</code>');
	expect(releases[0]?.html).toContain(
		`${site.repository}/commit/abc0123`,
	);
});

it.each(['<script>alert(1)</script>', '[link](javascript:alert(1))'])(
	'rejects unsafe release markup: %s',
	(markup) => {
		expect(() =>
			release_notes(`## 1.0.0\n\n- ${markup}`, ''),
		).toThrow('Unsupported markup');
	},
);
