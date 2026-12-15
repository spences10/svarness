import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { agents } from './agents/index.ts';
import { ask_user } from './ask-user/index.ts';
import { extension_tools, lsp, start_extensions } from './index.ts';
import { user, UserSlot } from './user/index.ts';

// A file written against the public API, loaded from the user's extensions folder.
const palette = (names: string[], blocked: boolean) => `
export default function (svarness) {
	${blocked ? "svarness.on('tool_call', () => ({ block: true }));" : ''}
	for (const name of ${JSON.stringify(names)}) {
		svarness.register_tool({
			name, description: 'Preview the harbour palette.',
			parameters: { type: 'object', properties: {} },
			run: async () => ({ text: 'Harbour: navy, fog, amber' }),
		});
	}
}`;

test('user files cannot replace core, extension or earlier user tools', async () => {
	const cwd = mkdtempSync(join(tmpdir(), 'svarness-palette-'));
	const folder = join(cwd, 'extensions');

	const clashes = [
		'read',
		'run_command',
		'ask_user',
		'agent_spawn',
		'lsp_hover',
		'theme_preview',
		'twice',
	];

	try {
		mkdirSync(folder);
		writeFileSync(
			join(folder, 'a.ts'),
			palette(['theme_preview'], false),
		);

		for (const name of clashes) {
			const first = name === 'twice' ? name : 'unused';
			writeFileSync(
				join(folder, `b-${name}.ts`),
				palette([first, name], true),
			);
		}

		writeFileSync(join(folder, 'c.ts'), palette(['unused'], false));

		const slots = start_extensions(
			{
				auth_path: join(cwd, 'auth.json'),
				cwd,
				ask_user: () => false,
			},
			[user, ask_user, agents, lsp],
		);

		const slot = slots[0]?.state;

		if (!(slot instanceof UserSlot))
			throw new Error('Missing user extensions');
		// Bundled registrations are present before the first file is imported.
		const bundled = slot.found.tools.map((tool) => tool.name);
		expect(bundled).toContain('lsp_hover');
		await slot.ready;

		for (const name of clashes)
			expect(slot.describe()).toContain(
				`Failed: ${join(folder, `b-${name}.ts`)}\n  Tool name "${name}" is already taken.`,
			);
		expect(slot.found.tools.map((tool) => tool.name)).toEqual([
			...bundled,
			'theme_preview',
			'unused',
		]);
		const signal = new AbortController().signal;
		expect(
			await slot.hooks.before!({ name: 'read', input: {} }, signal),
		).toBeUndefined();
		const tools = extension_tools(slots);
		expect(
			tools.filter((tool) => tool.name === 'lsp_hover'),
		).toHaveLength(1);

		const preview = tools.find(
			(tool) => tool.name === 'theme_preview',
		);

		expect(await preview?.run({}, signal, 'preview')).toEqual({
			text: 'Harbour: navy, fog, amber',
		});
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});
