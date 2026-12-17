import { log_redactor } from '@svarness/app/observe';
import type { ExtensionApi } from '@svarness/domain/extension-api';
import { expect, test, vi } from 'vite-plus/test';
import { UserExtensions } from './registry.ts';

function fixture() {
	const found = new UserExtensions();

	const mask = log_redactor(
		undefined,
		undefined,
		() => found.redactions,
	);

	return { found, mask };
}

test('readers receive no text, credentials or host context; failures stay private', async () => {
	const { found, mask } = fixture();
	const notify = vi.fn();
	found.notify = notify;
	const first = 'opaque-first-value';
	const second = 'opaque-second-value';
	const read = vi.fn(() => [second]);
	await found.register((api) => {
		api.register_redactions(() => [first]);
		api.register_redactions(() => {
			throw new Error('private-reader-error');
		});
	}, 'first');
	await found.register((api) => {
		api.register_redactions(read);
		expect(api.helpers.redact(first)).toBe(first);
	}, 'second');

	expect(mask(`${first} ${second}`)).toBe(
		'[REDACTED:Known Secret] [REDACTED:Known Secret]',
	);
	expect(read.mock.calls).toEqual([[]]);
	expect(read.mock.contexts).toEqual([undefined]);
	expect(notify).not.toHaveBeenCalled();
	found.dispose();
});

test('snapshots keep their own values across rotation, cleanup and disposal', async () => {
	const { found, mask } = fixture();
	const values = ['before-rotation'];
	const read = vi.fn(() => values);
	let owner!: ExtensionApi;
	await found.register((api) => {
		owner = api;
	});
	const stop = owner.register_redactions(read);
	const snapshot = mask.snapshot!();
	values[0] = 'after-rotation';
	expect(snapshot('before-rotation')).toBe('[REDACTED:Known Secret]');
	expect(snapshot('after-rotation')).toBe('after-rotation');
	expect(read).toHaveBeenCalledTimes(1);
	expect(mask('after-rotation')).not.toContain('after-rotation');
	stop();
	expect(mask('after-rotation')).toBe('after-rotation');
	owner.register_redactions(read);
	stop();
	expect(mask('after-rotation')).not.toContain('after-rotation');
	found.dispose();
	owner.register_redactions(read);
	expect(mask('after-rotation')).toBe('after-rotation');
	expect(read).toHaveBeenCalledTimes(3);
	expect(snapshot('before-rotation')).toBe('[REDACTED:Known Secret]');
});

test('pending and failed registrations cannot contribute or revive a reader', async () => {
	const { found, mask } = fixture();
	const read = vi.fn(() => ['unpublished']);
	const wait = Promise.withResolvers<void>();
	let stale!: ExtensionApi;

	const setup = found.register((api) => {
		stale = api;
		api.register_redactions(read);

		return wait.promise;
	});

	expect(mask('unpublished')).toBe('unpublished');
	wait.reject(new Error('setup failed'));
	await expect(setup).rejects.toThrow('setup failed');
	stale.register_redactions(read);
	expect(mask('unpublished')).toBe('unpublished');
	expect(read).not.toHaveBeenCalled();
	found.dispose();
});
