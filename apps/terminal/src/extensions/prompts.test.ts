import type { ExtensionPrompt } from '@svarness/domain/extension-api';
import { expect, test, vi } from 'vite-plus/test';
import {
	documented_extension,
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import {
	offline_extensions,
	start_extensions,
	user,
} from './index.ts';

test('a standalone extension updates an expanded feed and unloads it', async () => {
	const live = extension_workspace();

	const extension_files = [
		documented_extension(live.cwd, 'ticks.ts'),
	];

	const runtime = start_extensions({ ...live, extension_files }, [
		user,
	]);

	await runtime.user.ready;
	const { frame, gone, keys } = await render_extension(runtime, 60);
	const open = runtime.user.run('ticks', '');
	await frame('Elapsed');
	keys.pressEnter();
	await frame('Ticks: 0');
	await frame('Ticks: 1');
	runtime.user.found.dispose();
	await open;
	await gone('Elapsed');
});

async function screen(width: number) {
	const extensions = offline_extensions([]);

	return {
		...(await render_extension(extensions, width)),
		prompts: extensions.user.context(undefined, 'test').ui,
	};
}

test('aborting before mount and in the queue leaves other prompts and questions in order', async () => {
	const { prompts, frame, keys } = await screen(60);
	const loading = new AbortController();
	const skip = new AbortController();
	const busy = { kind: 'busy', title: 'Loading' } as const;
	const ask = prompts.panel.bind(prompts);
	expect(await ask(busy, AbortSignal.abort())).toBeUndefined();
	const first = ask(busy, loading.signal);

	const pick = ask({
		kind: 'pick',
		title: 'Destination',
		options: [
			{ id: 'a', label: 'Alpha' },
			{ id: 'b', label: 'Beta', description: 'Second' },
		],
	});

	const skipped = ask(busy, skip.signal);
	const question = prompts.confirm('Continue?');

	const input = ask({
		kind: 'input',
		title: 'Name',
		value: 'Default',
	});

	const last = ask({ kind: 'busy', title: 'Checking' });
	skip.abort();
	loading.abort();
	expect(await skipped).toBeUndefined();
	expect(await first).toBeUndefined();
	await frame('Beta · Second');
	keys.pressArrow('down');
	keys.pressEnter();
	expect(await pick).toBe('b');
	await frame('Continue?');
	keys.pressEnter();
	expect(await question).toBe(true);
	await frame('Default');
	keys.pressEnter();
	expect(await input).toBe('Default');
	await frame('Checking');
	keys.pressEscape();
	expect(await last).toBeUndefined();
});

test('invalid or mutated panel data cannot break the picker or unmask a field', async () => {
	const { prompts, frame, keys } = await screen(64);
	const broken = { kind: 'pick', title: 'Broken' } as const;

	// SAFETY: simulate a JS extension omitting options; prompt_user validates before opening the panel.
	await expect(
		prompts.panel(broken as ExtensionPrompt),
	).rejects.toThrow('Invalid extension panel');

	const spec: ExtensionPrompt = {
		kind: 'secret',
		title: 'Private entry',
	};

	const answer = prompts.panel(spec);
	spec.kind = 'input';
	await frame('Private entry');
	await keys.typeText('private');
	expect(await frame('•••••••')).not.toContain('private');
	keys.pressEnter();
	expect(await answer).toBe('private');
});

test.each([44, 110])(
	'queued fields reset after a masked entry at %i columns',
	async (width) => {
		const { prompts, frame, keys } = await screen(width);

		const spec = {
			kind: 'secret',
			title: 'Credential',
			placeholder: 'Paste key',
			error: 'Key required',
		} as const;

		const first = prompts.panel(spec);
		const again = prompts.panel(spec);

		const optional = prompts.panel({
			kind: 'input',
			title: 'Note',
			allow_empty: true,
		});

		await frame('Key required');
		keys.pressEnter();
		await keys.typeText('secret');
		const masked = await frame('••••••');
		expect(masked).not.toContain('secret');
		keys.pressEnter();
		expect(await first).toBe('secret');
		expect(await frame('Paste key')).not.toContain('••••••');
		keys.pressEscape();
		expect(await again).toBeUndefined();
		await frame('Note');
		keys.pressEnter();
		expect(await optional).toBe('');

		using errors = vi.spyOn(console, 'error');
		const cancel = prompts.panel({ kind: 'input', title: 'Address' });
		await frame('Address');
		keys.pressEscape();
		expect(await cancel).toBeUndefined();
		expect(errors).not.toHaveBeenCalled();
	},
);
