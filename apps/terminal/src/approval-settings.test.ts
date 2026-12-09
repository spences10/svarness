import { Conversation } from '@svarness/core';
import {
	create_workspace_tools,
	policy_files,
	policy_source,
	rule_writer,
} from '@svarness/local';
import { until } from '@svarness/test-support';
import { approval_fields, themes } from '@svarness/view';
import { expect, test } from 'bun:test';
import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { bind_outside_review } from './outside-review.svelte';
import SettingsPanel from './settings-panel.svelte';
import { settings_rows } from './settings-rows';
import { Settings } from './settings.svelte';

for (const width of [52, 100])
	test(`F2 Approvals lists every control at ${width} columns`, async () => {
		const ui = await testRender(SettingsPanel, {
			width,
			height: 25,
			props: {
				settings: new Settings(),
				theme: themes[0],
				onclose() {},
			},
		});

		try {
			await ui.mockInput.typeText('approvals');
			await ui.waitForFrame((s) => s.includes('› Approvals'));
			ui.mockInput.pressEnter();

			const frame = await ui.waitForFrame((s) =>
				s.includes('Settings · Approvals'),
			);

			for (const field of approval_fields)
				expect(frame).toContain(field.label);
		} finally {
			await ui.dispose();
		}
	});

test('Approvals owns its fields; preferences survive reopening', async () => {
	const data = new Map<string, string>();

	const store = {
		getSetting: (k: string) => data.get(k),
		setSetting: (k: string, v?: string) => {
			if (v) data.set(k, v);
			else data.delete(k);
		},
	};

	const settings = new Settings(store);

	const approvals = settings_rows(settings, 'approvals', '').map(
		(f) => f.key,
	);

	expect(approvals).toEqual([
		'edit_mode',
		'review_outside',
		'shell_review',
		'tool_review',
		'branch_prompt',
		'tool_rounds',
		'project_trust',
		'ask_user',
		'sandbox_prompt',
	]);
	const general = settings_rows(settings, undefined, '');
	expect(general.filter((f) => f.key === 'approvals')).toHaveLength(
		1,
	);
	expect(
		general.filter((f) =>
			approval_fields.some((a) => a.key === f.key),
		),
	).toHaveLength(0);
	await settings.set_approval('branch_prompt', 'off');
	expect(new Settings(store).branch_prompt).toBe('off');
	await settings.set_approval('tool_review', 'off');
	await settings.set_approval('ask_user', 'off');
	await settings.set_approval('sandbox_prompt', 'off');
	await settings.set_approval('project_trust', 'never');
	await settings.set_approval('tool_rounds', 'off');
	const again = new Settings(store);
	expect(again.tool_review).toBe('off');
	expect(again.ask_user).toBe('off');
	expect(again.sandbox_prompt).toBe('off');
	expect(again.project_trust).toBe('never');
	expect(again.tool_rounds).toBe('off');
	expect(again.rules.tools_unreviewed).toBe(true);
	expect(new Settings().rules.tools_unreviewed).toBeUndefined();
});

test('root F2 search finds each nested approval once by label', () => {
	const settings = new Settings();

	for (const field of approval_fields) {
		const found = settings_rows(
			settings,
			undefined,
			field.label.toLowerCase(),
		);

		expect(found.map((row) => row.key)).toEqual([field.key]);
	}
});

test('a reviewed outside-write preference persists without weakening Ask or a project policy', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'approval-test-'));

	try {
		const root = join(dir, 'work');

		const files = policy_files(root, {
			XDG_CONFIG_HOME: join(dir, 'config'),
		});

		await mkdir(dirname(files.project), { recursive: true });
		await mkdir(dirname(files.user), { recursive: true });
		const original = '{"deny":["*.csv"]}';
		await writeFile(files.user, original);
		const settings = new Settings();
		settings.policy = policy_source(files);

		const tools = await create_workspace_tools(root, {
			guardrails: () => settings.guardrails,
		});

		const writer = rule_writer(tools.writer, () => settings.policy());

		const chat = new Conversation({
			writer,
			model: {
				async reply(input) {
					await input.on_change!({
						path: join(dir, 'note'),
						contents: input.messages.at(-1)!.text,
					});
				},
			},
		});

		const close = bind_outside_review(settings, chat, writer);
		await settings.set_approval('review_outside', 'off');
		expect(chat.review?.change?.reason).toContain('Policy files');
		expect(await readFile(files.user, 'utf8')).toBe(original);
		chat.review!.decline();
		await until(() => !chat.review);
		expect(settings.review_outside).toBe('on');
		await settings.set_approval('review_outside', 'off');
		chat.review!.approve();
		await until(() => !chat.review);
		expect(JSON.parse(await readFile(files.user, 'utf8'))).toEqual({
			deny: ['*.csv'],
			review_outside: false,
		});
		const again = new Settings();
		again.policy = policy_source(files);
		expect(again.review_outside).toBe('off');
		await chat.send('auto');
		expect(await readFile(join(dir, 'note'), 'utf8')).toBe('auto');
		chat.mode = 'ask';
		const turn = chat.send('ask');
		await until(() => !!chat.review);
		chat.review!.decline();
		await turn;
		expect(await readFile(join(dir, 'note'), 'utf8')).toBe('auto');
		await writeFile(files.project, '{"review_outside":true}');
		expect(settings.outside_lock).toContain('project');

		const refused = await settings
			.set_approval('review_outside', 'off')
			.then(
				() => '',
				(e: Error) => e.message,
			);

		expect(refused).toContain('project');
		chat.mode = 'auto';
		const locked = chat.send('locked');
		await until(() => !!chat.review);
		chat.review!.decline();
		await locked;
		expect(await readFile(join(dir, 'note'), 'utf8')).toBe('auto');
		close();
		chat.dispose();
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
