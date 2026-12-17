import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import {
	agents,
	ask_user,
	extension_tools,
	start_extensions,
	user,
} from './index.ts';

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

		const runtime = start_extensions(
			{
				auth_path: join(cwd, 'auth.json'),
				cwd,
				ask_user: () => true,
			},
			[user, ask_user, agents],
		);

		const slot = runtime.user;
		const bundled = slot.found.tools.map((tool) => tool.name);
		expect(bundled).toContain('ask_user');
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
		const tools = extension_tools(runtime);
		expect(
			tools.filter((tool) => tool.name === 'ask_user'),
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
