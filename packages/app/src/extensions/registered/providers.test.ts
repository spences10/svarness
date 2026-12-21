import type { HarnessApi } from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { UserExtensions } from '../registry.ts';

test('values are published together, in load order, without interpreting their keys', async () => {
	const registry = new UserExtensions();
	let read!: HarnessApi['provided'];
	await registry.register((api) => {
		read = (key) => api.provided(key);
	}, 'reader');

	const first = () => 'first';
	let late!: HarnessApi['provide'];
	await registry.register((api) => {
		late = (key, value) => api.provide(key, value);
		api.provide('notes.source', first);
		expect(read('notes.source')).toEqual([]);
		expect(() => api.provide('', 1)).toThrow('Invalid provision key');
	}, 'first');
	await expect(
		registry.register((api) => {
			api.provide('notes.source', 'not published');
			throw new Error('Setup failed');
		}),
	).rejects.toThrow('Setup failed');
	await registry.register((api) => {
		api.provide('notes.source', 2);
		api.provide('notes.source', 3);
	});
	expect(read('notes.source')).toEqual([first, 2, 3]);
	expect(read('unused')).toEqual([]);
	expect(() => late('notes.source', 1)).toThrow('during setup');
	registry.dispose();
	expect(read('notes.source')).toEqual([]);
});
