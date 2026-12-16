import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { doc_commands, launch_command } from './messaging.ts';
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
	globalThis.localStorage = {
		get length() {
			return store.size;
		},
		clear: () => store.clear(),
		getItem: (key) => store.get(key) ?? null,
		key: (index) => [...store.keys()][index] ?? null,
		removeItem: (key) => void store.delete(key),
		setItem: (key, value) => void store.set(key, value),
	};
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

describe('documentation commands', () => {
	it.each([
		['npm', 'npx', 'npm install -g'],
		['pnpm', 'pnpx', 'pnpm add -g'],
		['bun', 'bunx', 'bun add -g'],
	] as const)(
		'keeps the version and arguments for %s',
		(manager, runner, install) => {
			const code =
				'node --version\nnpx svarness@latest --help\nnpx svarness@latest -e confirm-shell.mts';

			expect(doc_commands(code, manager)).toBe(
				`node --version\n${runner} svarness@latest --help\n${runner} svarness@latest -e confirm-shell.mts`,
			);
			expect(doc_commands('npm install -g svarness', manager)).toBe(
				`${install} svarness`,
			);
		},
	);

	it('leaves other packages, project scripts and MCP configuration alone', () => {
		const code = 'npx prettier\npnpm run check\n"command": "npx"';
		expect(doc_commands(code, 'bun')).toBe(code);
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
