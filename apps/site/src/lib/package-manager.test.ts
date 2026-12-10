import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { launch_command } from './messaging.ts';
import {
	choose_package_manager,
	is_package_manager,
	package_manager,
	package_manager_key,
	restore_package_manager,
} from './package-manager.svelte.ts';

const store = new Map<string, string>();

beforeEach(() => {
	store.clear();
	package_manager.current = 'npm';
	// SAFETY: the code under test calls only getItem and setItem.
	globalThis.localStorage = {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) =>
			void store.set(key, value),
	} as Storage;
});

describe('launch_command', () => {
	it.each([
		['npm', '', 'npx svarness'],
		['pnpm', '', 'pnpx svarness'],
		['bun', '', 'bunx svarness'],
		['pnpm', '--demo', 'pnpx svarness --demo'],
	] as const)('%s %s', (manager, args, expected) => {
		expect(launch_command(manager, args)).toBe(expected);
	});
});

describe('package manager choice', () => {
	it('starts as npm', () => {
		restore_package_manager();
		expect(package_manager.current).toBe('npm');
	});

	it('keeps a choice for the next visit', () => {
		choose_package_manager('bun');
		expect(store.get(package_manager_key)).toBe('bun');

		package_manager.current = 'npm';
		restore_package_manager();
		expect(package_manager.current).toBe('bun');
	});

	it('ignores a stored value it does not know', () => {
		store.set(package_manager_key, 'yarn');
		restore_package_manager();
		expect(package_manager.current).toBe('npm');
		expect(is_package_manager('yarn')).toBe(false);
	});
});
