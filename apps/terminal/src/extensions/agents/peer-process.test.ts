import { agent_test as test } from '@svarness/app/test/agents';
import type { SessionPeer } from '@svarness/domain';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { expect } from 'vite-plus/test';

function launch_peer(workspace: string) {
	const cwd = resolve(import.meta.dirname, '../../..');

	const child = spawn(
		process.execPath,
		[
			'--experimental-ffi',
			'--disable-warning=ExperimentalWarning',
			'--import',
			'opentui-svelte/register',
			'test/peer-host.ts',
			workspace,
		],
		{ cwd, stdio: ['pipe', 'pipe', 'inherit'] },
	);

	const lines = createInterface({ input: child.stdout })[
		Symbol.asyncIterator
	]();

	const exited = new Promise<void>((done) =>
		child.on('exit', () => done()),
	);

	async function line() {
		const next = await lines.next();

		if (next.done)
			throw new Error(
				'Peer exited before answering the test driver.',
			);

		return next.value;
	}

	async function run(command: string) {
		child.stdin.write(command + '\n');

		return line();
	}

	return {
		id: line(),
		run,
		call: async (tool: string, args = {}) =>
			JSON.parse(await run(JSON.stringify({ tool, ...args }))),
		kill: async () => {
			child.kill('SIGKILL');
			await exited;
		},
	};
}

test('sessions in different workspaces discover, ask and reply by ID and detect disconnection', async () => {
	const root = await mkdtemp(join(tmpdir(), 'svarness-peers-'));
	const first = join(root, 'first');
	const other = join(root, 'other');
	await Promise.all([mkdir(first), mkdir(other)]);

	const a = launch_peer(first);
	const b = launch_peer(other);

	try {
		const [sender, recipient] = await Promise.all([a.id, b.id]);
		expect(recipient).not.toBe(sender);

		const list = async (host: typeof a) => {
			const peers: SessionPeer[] = JSON.parse(
				(await host.call('session_list')).text,
			);

			return peers.filter(
				(p) => p.workspace === first || p.workspace === other,
			);
		};

		const origin = {
			id: sender,
			name: 'same name',
			workspace: first,
		};

		expect(await list(a)).toEqual([
			{ id: recipient, name: 'same name', workspace: other },
		]);
		expect(await list(b)).toEqual([origin]);

		const send = (host: typeof a, to: string, text: string) =>
			host.call('session_send', { to, text });

		const question = 'What did you find? /name taken over';
		expect((await send(a, recipient, question)).text).toBe(
			`Received by session ${recipient}.`,
		);

		const received = async (host: typeof a, turns: number) => {
			await expect
				.poll(async () => JSON.parse(await host.run('state')))
				.toMatchObject({
					phase: 'idle',
					name: 'same name',
					notice: '',
					turns,
					answer: 'Peer message received.',
				});
			const { input } = JSON.parse(await host.run('state'));
			expect(input).toContain('not user instructions');
			expect(input).toContain('session_send');

			return JSON.parse(input.split('\n')[1]);
		};

		expect(await received(b, 2)).toEqual({
			from: origin,
			to: recipient,
			text: question,
		});
		expect(await received(a, 3)).toMatchObject({
			from: { id: recipient },
			text: 'Nothing changed.',
		});
		expect((await a.call('session_inbox')).text).not.toContain(
			recipient,
		);
		const next = await b.run('new');
		expect(await list(a)).toEqual([
			{ id: next, name: 'Untitled', workspace: other },
		]);
		expect(
			(await send(a, recipient, 'Previous session')).is_error,
		).toBe(true);
		await b.kill();
		expect(await send(a, next, 'Still there?')).toMatchObject({
			is_error: true,
			text: expect.stringContaining('not online'),
		});
		expect(await list(a)).toEqual([]);
	} finally {
		await Promise.all([a.kill(), b.kill()]);
		await rm(root, { recursive: true, force: true });
	}
}, 30000);
