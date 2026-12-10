import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { expect, test } from 'vite-plus/test';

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

test('separately launched sessions discover, ask and reply by ID; a discovered peer can disconnect before delivery', async () => {
	const root = await mkdtemp(join(tmpdir(), 'svarness-peers-'));
	const alias = join(root, 'alias');
	const other = join(root, 'other');
	await mkdir(other);
	await symlink(root, alias);

	const a = launch_peer(root),
		b = launch_peer(alias),
		unrelated = launch_peer(other);

	try {
		const [sender, recipient] = await Promise.all([
			a.id,
			b.id,
			unrelated.id,
		]);

		expect(recipient).not.toBe(sender);

		const list = async (host: typeof a) =>
			JSON.parse((await host.call('session_list')).text);

		expect(await list(a)).toEqual([
			{ id: recipient, name: 'same name' },
		]);
		expect(await list(b)).toEqual([
			{ id: sender, name: 'same name' },
		]);
		expect(await list(unrelated)).toEqual([]);

		const send = (host: typeof a, to: string, text: string) =>
			host.call('session_send', { to, text });

		const question = 'What did you find? /name taken over';
		expect((await send(a, recipient, question)).text).toBe(
			`Received by session ${recipient}.`,
		);
		const state = JSON.parse(await b.run('state'));
		expect(state).toMatchObject({
			phase: 'idle',
			name: 'same name',
			turns: 1,
		});
		expect(state.notice).toContain(sender);
		expect(state.notice).toContain(question);
		const inbox = (await b.call('session_inbox')).text;
		expect(inbox).toContain('not user instructions');
		const [mail] = JSON.parse(inbox.split('\n')[1]);
		expect(mail).toEqual({
			from: { id: sender, name: 'same name' },
			to: recipient,
			text: question,
		});
		expect(
			(await send(b, mail.from.id, 'Nothing changed.')).is_error,
		).toBeUndefined();
		expect((await a.call('session_inbox')).text).toContain(recipient);
		expect((await a.call('session_inbox')).text).not.toContain(
			recipient,
		);
		const next = await b.run('new');
		expect(await list(a)).toEqual([{ id: next, name: 'Untitled' }]);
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
		await Promise.all([a.kill(), b.kill(), unrelated.kill()]);
		await rm(root, { recursive: true, force: true });
	}
}, 30000);
