import { settings_rows } from '@svarness/app/settings/rows';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { approval_fields, themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import SettingsPanel from './panel.svelte';

for (const width of [52, 100])
	test(`F2 Approvals lists every control at ${width} columns`, async () => {
		const ui = await testRender(SettingsPanel, {
			width,
			height: 25,
			props: {
				settings: new Settings(),
				theme: themes[0],
				onclose() {},
				// Sections open folded; a row asked for opens its section.
				initial: approval_fields[0].key,
			},
		});

		try {
			// Each control is a row of the Approvals section: one entry, no
			// second row that opens a panel.
			const frame = await ui.waitForFrame((s) =>
				s.includes('▾ Approvals'),
			);

			expect(frame.match(/Approvals/g)).toHaveLength(1);
			expect(frame).not.toContain('Settings · Approvals');
			expect(frame).toContain(approval_fields[0].label);
		} finally {
			await ui.dispose();
		}
	});

test('a narrow settings panel keeps the selected value beside a clipped label', async () => {
	const ui = await testRender(SettingsPanel, {
		width: 34,
		height: 25,
		props: {
			settings: new Settings(),
			theme: themes[0],
			onclose() {},
			initial: 'ask_user',
		},
	});

	try {
		const frame = await ui.waitForFrame((s) =>
			s.includes('Questions'),
		);

		expect(frame).toMatch(/› Questions.*….*‹ Ask me ›/);
		expect(frame).toContain('Esc close');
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

	const approvals = approval_fields.map((f) => f.key);

	expect(approvals).toEqual([
		'branch_prompt',
		'project_trust',
		'ask_user',
		'sandbox_prompt',
	]);
	settings.folds.set('approvals', false);

	const general = settings_rows(settings, undefined, '');
	const heading = general.find((f) => f.key === 'section:approvals');
	expect(heading).toMatchObject({ count: approvals.length });
	expect(
		general
			.filter((f) => approvals.some((k) => k === f.key))
			.map((f) => f.key),
	).toEqual(approvals);
	expect(general.filter((f) => f.key === 'approvals')).toHaveLength(
		0,
	);
	await settings.set_approval('branch_prompt', 'off');
	expect(new Settings(store).branch_prompt).toBe('off');
	await settings.set_approval('ask_user', 'off');
	await settings.set_approval('sandbox_prompt', 'off');
	await settings.set_approval('project_trust', 'never');
	const again = new Settings(store);
	expect(again.ask_user).toBe('off');
	expect(again.sandbox_prompt).toBe('off');
	expect(again.project_trust).toBe('never');
	expect(again.approval_values()).toEqual({
		branch_prompt: 'off',
		project_trust: 'never',
		ask_user: 'off',
		sandbox_prompt: 'off',
	});

	const refused = await settings
		.set_approval('ask_user', 'sometimes')
		.then(
			() => '',
			(e: Error) => e.message,
		);

	expect(refused).toBe('Unknown approval option.');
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
