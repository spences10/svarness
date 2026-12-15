import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { ProjectTrust } from '@svarness/app/trust';
import { Questions } from '@svarness/ask-user';
import { McpSlot } from '@svarness/mcp';
import { oauth_fixture } from '@svarness/mcp/testing';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import {
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import { settings_store } from '../test/settings.ts';
import {
	extension_tools,
	mcp,
	MountedExtensions,
	start_extensions,
} from './index.ts';

test.each([60, 120])(
	'/mcp login takes the pasted address and connects (%i wide)',
	async (width) => {
		const { create, auth_path } = await oauth_fixture();
		const session = create();
		let page = '';

		const open_url = async (url: string) => {
			page = url;

			return false;
		};

		const runtime = start_extensions(
			{ auth_path, cwd: dirname(auth_path) },
			[mcp],
			{ mcp: new McpSlot(session, open_url) },
		);

		const { keys, frame } = await render_extension(runtime, width);

		// The picker types `/mcp `, then Enter runs it.
		await keys.typeText('/mcp');
		keys.pressEnter();
		await frame('/mcp  ');
		keys.pressEnter();
		await frame('needs sign-in');

		const login = async () => {
			await keys.typeText('/mcp login remote');
			keys.pressEnter();
			await frame('Enter submit · Esc cancel');
		};

		await login();
		keys.pressEscape();
		await frame('Sign-in cancelled.');
		expect(session.tools()).toEqual([]);
		await login();

		// A browser on another machine cannot follow the loopback redirect.
		const answer = await fetch(page, { redirect: 'manual' });
		await keys.typeText(answer.headers.get('location')!);
		keys.pressEnter();
		await frame('Signed in · remote (user): connected, 1 tool.');
		expect(session.tools().map((t) => t.name)).toEqual([
			'mcp__remote__echo',
		]);
	},
);

// A real stdio child marks both launch and EOF in its workspace.
const server = `
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync('events', '+');
const answers = {
	initialize: {
		protocolVersion: '2025-06-18', serverInfo: { name: 'local', version: '1' },
		capabilities: { tools: {} }, instructions: 'Local tools.'
	},
	'tools/list': { tools: ['echo', 'photo'].map(name => ({ name, inputSchema: { type: 'object' } })) },
	'tools/call': { content: [{ type: 'text', text: 'hello' }, { type: 'image', mimeType: 'image/png', data: 'YQ==' }] }
};
for await (const line of createInterface({ input: process.stdin })) {
	const { id, method } = JSON.parse(line);
	if (id !== undefined) console.log(JSON.stringify({ jsonrpc: '2.0', id, result: answers[method] }));
}
appendFileSync('events', '-');
`;

function local_mcp(cwd: string) {
	const folder = join(cwd, '.svarness');
	mkdirSync(folder);
	writeFileSync(
		join(folder, 'mcp.json'),
		JSON.stringify({
			mcpServers: {
				local: {
					command: process.execPath,
					args: ['--input-type=module', '-e', server],
					toolExposure: { photo: 'codemode' },
				},
			},
		}),
	);
	const store = settings_store();
	const questions = new Questions();

	const trust = new ProjectTrust({
		cwd,
		questions,
		store: { saved: () => undefined, save: () => {} },
		setting: () => 'ask',
	});

	const events = join(cwd, 'events');

	return {
		questions,
		trust,
		events: () =>
			existsSync(events) ? readFileSync(events, 'utf8') : '',
		choose: (label: string) =>
			questions.answer(questions.pending!.id, {
				kind: 'answered',
				picked: [label],
			}),
		open() {
			const extensions = new ExtensionSettings(store);

			const slots = start_extensions(
				{ auth_path: join(cwd, 'auth.json'), cwd, trust, extensions },
				[mcp],
			);

			const mounted = new MountedExtensions(slots, {
				report: () => {},
				open_panel: () => {
					throw new Error('Unexpected panel');
				},
			});

			return {
				mounted,
				extensions,
				tools: () => extension_tools(slots),
			};
		},
	};
}

test('project MCP tools follow trust, commands and reload without leaking a child process', async () => {
	const local = local_mcp(extension_workspace().cwd);
	const { mounted, tools, extensions } = local.open();

	const connected = () =>
		expect.poll(() => tools().length, { timeout: 3000 }).toBe(2);

	try {
		expect(local.questions.pending?.items[0].question).toContain(
			'mcp.json',
		);
		expect(tools()).toEqual([]);
		expect(local.events()).toBe('');
		local.choose('Trust this session only');
		await connected();
		expect(tools()).toMatchObject([
			{ name: 'mcp__local__echo', codemode: 'also' },
			{
				name: 'mcp__local__photo',
				codemode: 'only',
				group: { name: 'mcp__local', summary: 'Local tools.' },
			},
		]);
		expect(
			await tools()[1].run({}, new AbortController().signal),
		).toEqual({
			text: 'hello',
			images: [{ mime: 'image/png', data: 'YQ==' }],
		});
		await mounted.run('mcp', 'disable local');
		expect(tools()).toEqual([]);
		expect(local.events()).toBe('+-');
		await mounted.run('mcp', 'enable local');
		await connected();
		local.trust.ask('Revoke?', true);
		local.choose('Do not trust');
		await expect.poll(local.events).toBe('+-+-');
		expect(tools()).toEqual([]);
		local.trust.ask('Allow?', true);
		local.choose('Trust this session only');
		await connected();
		extensions.toggle('mcp');
	} finally {
		mounted.dispose();
	}

	expect(tools()).toEqual([]);
	await expect.poll(local.events).toBe('+-+-+-');
	const disabled = local.open();

	try {
		expect(disabled.mounted.run('mcp', '')).toBeUndefined();
		expect(disabled.tools()).toEqual([]);
		expect(local.questions.pending).toBeUndefined();
	} finally {
		disabled.mounted.dispose();
	}
});
