import { settings_rows } from '@svarness/app/settings/rows';
import { Settings } from '@svarness/app/settings/settings.svelte';
import {
	approval_fields,
	type ApprovalKey,
} from '@svarness/app/settings/approval-fields';
import { themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import { settings_store } from '../test/settings.ts';
import SettingsPanel from './panel.svelte';

async function approvals(
	width: number,
	initial: ApprovalKey = approval_fields[0].key,
) {
	// Asking for a row opens its folded section.
	const ui = await testRender(SettingsPanel, {
		width,
		height: 25,
		props: {
			settings: new Settings(),
			theme: themes[0],
			onclose() {},
			initial,
		},
	});

	try {
		return await ui.waitForFrame((s) => s.includes('▾ Approvals'));
	} finally {
		await ui.dispose();
	}
}

for (const width of [52, 100])
	test(`F2 Approvals lists every control at ${width} columns`, async () => {
		const frame = await approvals(width);
		expect(frame.match(/Approvals/g)).toHaveLength(1);
		expect(frame).not.toContain('Settings · Approvals');

		for (const field of approval_fields)
			expect(frame).toContain(field.label);
	});

test('a narrow settings panel keeps the selected value beside a clipped label', async () => {
	const frame = await approvals(34, 'ask_user');
	expect(frame).toMatch(/› Questions.*….*‹ Ask me ›/);
	expect(frame).toContain('Esc close');
});

test('reopening restores approval choices and ignores invalid saved options', () => {
	const store = settings_store();
	const settings = new Settings(store);

	const choices = {
		branch_prompt: 'off',
		project_trust: 'never',
		ask_user: 'off',
		sandbox_prompt: 'off',
	};

	for (const { key } of approval_fields)
		settings.set(key, choices[key]);
	expect(new Settings(store)).toMatchObject(choices);

	store.setSetting('ask_user', 'sometimes');
	expect(new Settings(store)).toMatchObject({
		...choices,
		ask_user: new Settings().ask_user,
	});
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
