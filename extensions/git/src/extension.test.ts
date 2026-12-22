import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExtensionContext, ExtensionKeyEvent, HarnessApi, ViewContext, ViewNode } from 'svarness';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import register from './extension.ts';

const repos: string[] = [];

afterEach(() => {
	for (const repo of repos.splice(0)) execFileSync('rm', ['-rf', repo]);
});

function git(repo: string, ...args: string[]) {
	return execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
}

function repo_fixture() {
	const repo = mkdtempSync(join(tmpdir(), 'svarness-git-'));
	repos.push(repo);
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test User');
	git(repo, 'config', 'user.email', 'test@example.com');
	writeFileSync(join(repo, 'one.txt'), 'one\n');
	writeFileSync(join(repo, 'two.txt'), 'two\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'initial');
	writeFileSync(join(repo, 'one.txt'), 'one changed\n');
	writeFileSync(join(repo, 'two.txt'), 'two changed\n');
	return repo;
}

function find(node: ViewNode, type: string, id?: string): ViewNode | undefined {
	if (node.type === type && (!id || node.id === id)) return node;
	if ('children' in node)
		for (const child of node.children) {
			const found = find(child, type, id);
			if (found) return found;
		}
	return undefined;
}

function harness(repo: string) {
	let spec: Parameters<NonNullable<ExtensionContext['ui']['view']>>[0] | undefined;
	let resolve_view: (() => void) | undefined;
	const view_context = {
		width: 120,
		height: 40,
		signal: new AbortController().signal,
		focused: undefined,
		refresh: vi.fn(),
		focus: vi.fn(),
		close: () => resolve_view?.(),
	} as unknown as ViewContext;
	const api = {
		interactive: true,
		cwd: repo,
		helper: undefined,
		helpers: {
			process_env: ({ set }: { base: string; set?: Record<string, string> }) => ({
				...process.env,
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null',
				...set,
			}),
		},
		register_command(command: unknown) {
			this.command = command;
		},
		command: undefined as any,
		ui: () => ({}),
	} as unknown as HarnessApi & { command: any };
	api.ui = (() => ({})) as any;
	register(api);
	const ctx = {
		signal: view_context.signal,
		ui: {
			view: (next: typeof spec) => {
				spec = next;
				return new Promise<void>((resolve) => { resolve_view = resolve; });
			},
		},
	} as unknown as ExtensionContext;
	return {
		command: api.command,
		ctx,
		mount() { spec!.mount?.(view_context); },
		render() { return spec!.render(view_context); },
		key(key: ExtensionKeyEvent) { return spec!.on_key?.(key, view_context); },
		close() { resolve_view?.(); },
	};
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 30));

test('opens a view, stages one file, commits it, and leaves the other unstaged', async () => {
	const repo = repo_fixture();
	const view = harness(repo);
	const opening = view.command.run('', view.ctx);
	view.mount();
	await wait();
	let tree = view.render();
	const files = tree.type === 'row' ? tree.children[0] : undefined;
	expect(files && 'children' in files && files.children.some((child) => child.type === 'button')).toBe(true);
	view.key({ name: 'space', ctrl: false, meta: false, shift: false, kind: 'press' });
	await wait();
	tree = view.render();
	const composer = find(tree, 'composer') as Extract<ViewNode, { type: 'composer' }>;
	composer.on_input?.('commit one');
	view.key({ name: 'enter', ctrl: true, meta: false, shift: false, kind: 'press' });
	await wait();
	expect(git(repo, 'log', '-1', '--format=%s').trim()).toBe('commit one');
	expect(git(repo, 'status', '--short')).toContain('two.txt');
	view.close();
	await opening;
});

test('keeps a draft when commit fails', async () => {
	const repo = repo_fixture();
	const view = harness(repo);
	const opening = view.command.run('', view.ctx);
	view.mount();
	await wait();
	const composer = find(view.render(), 'composer') as Extract<ViewNode, { type: 'composer' }>;
	composer.on_input?.('keep this draft');
	view.key({ name: 'enter', ctrl: true, meta: false, shift: false, kind: 'press' });
	await wait();
	const next = find(view.render(), 'composer') as Extract<ViewNode, { type: 'composer' }>;
	expect(next.value).toBe('keep this draft');
	view.close?.();
	await opening;
});
