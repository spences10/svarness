import type { HarnessApi } from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { live_extension_session } from '../../test/extensions.ts';

test('tool sessions export opaque turns, mask previews and expire on session switches', async () => {
	const { slot, chat, services } = await live_extension_session();
	Object.assign(chat, {
		redact: (text: string) => text.replace('secret', 'hidden'),
	});
	chat.restore([
		{ role: 'user', text: 'Fix secret' },
		{
			role: 'assistant',
			text: 'Done',
			changes: [
				{
					path: 'a',
					before: 'private',
					after: 'new',
					status: 'applied',
				},
			],
		},
	]);
	let owner!: HarnessApi;
	await slot.found.register((api) => {
		owner = api;
	});
	const session = owner.session(new AbortController().signal)!;
	const snapshot = session.turns();
	expect(snapshot.turns).toEqual([
		{ turn: 1, prompt: 'Fix hidden', changes_applied: 1 },
	]);
	Object.assign(snapshot.turns[0], { prompt: 'changed' });
	expect(session.turns().turns[0].prompt).toBe('Fix hidden');
	const handle = session.export_turn(1);
	expect(Object.keys(handle)).toEqual(['turn']);

	const { evaluation } = await import(
		new URL('./eval.ts', owner.runtime_url).href
	);

	// A cloned or foreign handle would be rejected before looking at the workspace.
	await expect(
		evaluation.save(
			owner.cwd,
			handle,
			'sample',
			undefined,
			new AbortController().signal,
		),
	).rejects.toThrow('not in a git repository');
	expect(() => session.export_turn(2)).toThrow('Unknown turn');
	await expect(session.allow_run('Run a check')).resolves.toBe(false);
	services.new_session();
	expect(() => session.turns()).toThrow();
	expect(() => session.export_turn(1)).toThrow();
	expect(() => session.trace()).toThrow();
	expect(() => owner.session(AbortSignal.abort())).toThrow();
});
