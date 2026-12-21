import { expect, test } from 'vite-plus/test';
import { extensions_text } from './extensions.ts';
import { prompt_sections, reply_prompt_parts } from './index.ts';

const info = {
	folders: [
		{ path: '/home/u/.config/svarness/extensions', scope: 'user' },
		{ path: '/work/app/.svarness/extensions', scope: 'project' },
	],
	loaded: [
		'/home/u/.config/svarness/extensions/no-rm.ts',
		'/work/app/.svarness/extensions/style/index.ts',
	],
	failed: [
		{
			file: '/home/u/.config/svarness/extensions/old.js',
			error: 'boom',
		},
	],
} as const;

test('the section gives resolved folders, each extension by name and file, and the docs page', () => {
	const text = extensions_text(
		{
			...info,
			folders: [...info.folders],
			loaded: [...info.loaded],
			failed: [...info.failed],
		},
		{ docs: true },
	);

	expect(text).toContain(
		'/home/u/.config/svarness/extensions (every project) and /work/app/.svarness/extensions (this project)',
	);
	expect(text).toContain(
		'no-rm (/home/u/.config/svarness/extensions/no-rm.ts)',
	);
	expect(text).toContain(
		'style (/work/app/.svarness/extensions/style/index.ts)',
	);
	expect(text).toContain(
		'old (/home/u/.config/svarness/extensions/old.js) failed to load: boom',
	);
	expect(text).toContain('"custom-extensions"');
	expect(text).toContain('"harness-api"');
	expect(text).toContain('svarness_docs');
	expect(text).toContain('api.register_command');
	expect(text).toContain('api.register_skills');
	expect(text).toContain('ctx.ui.select');
	expect(text).toContain('ctx.ui.input');
	expect(text).toContain(
		'F2 extension toggles take effect on the next /reload',
	);
	expect(text.length).toBeLessThan(1200);
});

test('package names identify loaded and failed entries with generic filenames', () => {
	const text = extensions_text(
		{
			folders: [],
			loaded: ['/a/dist/index.js'],
			failed: [{ file: '/b/dist/index.js', error: 'boom' }],
			names: {
				'/a/dist/index.js': 'search',
				'/b/dist/index.js': 'reports',
			},
		},
		{ docs: true },
	);

	expect(text).toContain('search (/a/dist/index.js)');
	expect(text).toContain(
		'reports (/b/dist/index.js) failed to load: boom',
	);
});

test('there is no section without extensions info, or when the model cannot change files', () => {
	expect(extensions_text(undefined, { docs: true })).toBe('');

	const section = (change: boolean) =>
		prompt_sections(
			reply_prompt_parts(
				{
					messages: [],
					signal: new AbortController().signal,
					on_event() {},
					...(change && {
						on_change: async () => ({ text: 'ok', is_error: false }),
					}),
				},
				{ tools: true, docs: false },
				{
					files: [],
					skills: [],
					warnings: [],
					cwd: '/work/app',
					home: '/home/u',
					extensions: {
						folders: [],
						loaded: [],
						failed: [],
					},
				},
			),
		).find((s) => s.name === 'Extensions');

	expect(section(false)).toBeUndefined();
	expect(section(true)?.text).toContain(
		'No extension is loaded now.',
	);
});
