import { expect, test } from 'vite-plus/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { action_names } from '@svarness/web/wire';
import {
	command_twin_issues,
	extension_half_issues,
} from './parity.ts';
import { core_commands } from './commands.ts';
import { extensions } from '../extensions/index.ts';

const web = join(import.meta.dirname, '../../../web/src');
const page_extensions = join(web, 'client/extensions');

// The apps cannot import each other, so the page's ids are read from the
// `id:` line of each folder's index.ts.
const page_ids = readdirSync(page_extensions, { withFileTypes: true })
	.filter((d) => d.isDirectory())
	.map((d) => {
		const source = readFileSync(
			join(page_extensions, d.name, 'index.ts'),
			'utf8',
		);

		const id = /^\s*id: '([^']+)',/m.exec(source)?.[1];

		if (!id) throw new Error(`${d.name}/index.ts has no id.`);

		return id;
	});

test('every extension has the same halves in the terminal and the page', () => {
	expect(
		extension_half_issues(
			extensions.map((e) => ({ id: e.id, part: 'part' in e.web })),
			page_ids,
		),
	).toEqual([]);
});

test('every core command says how the browser twin does it', () => {
	const route_source = ['server.svelte.ts', 'routes/index.ts']
		.map((f) => readFileSync(join(web, f), 'utf8'))
		.join('\n');

	expect(
		command_twin_issues(core_commands, action_names, route_source),
	).toEqual([]);
});
