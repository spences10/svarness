import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { extension_helpers } from './helpers.ts';

test('extension git identity supplies usable commit arguments when local settings are empty', async () => {
	using repo = mkdtempDisposableSync(
		join(tmpdir(), 'sandbox-author-'),
	);

	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo.path, encoding: 'utf8' });

	git('init', '-q');
	git('config', 'user.name', '');
	git('config', 'user.email', '');
	const author = await extension_helpers().git_identity(repo.path);
	expect(author.note).toContain(`${author.name} <${author.email}>`);
	expect(git(...author.args, 'config', 'user.name').trim()).toBe(
		author.name,
	);
	expect(git(...author.args, 'config', 'user.email').trim()).toBe(
		author.email,
	);
	expect(git('config', 'user.name').trim()).toBe('');
});

test('an extension can cancel a long request while reading the response', async () => {
	await using server = createServer((_request, reply) => {
		reply.write('waiting');
	}).listen(0, '127.0.0.1');

	await once(server, 'listening');
	const address = server.address();

	if (!(address instanceof Object)) throw new Error('No port');
	const controller = new AbortController();

	const response = await extension_helpers().fetch_no_idle_timeout(
		`http://127.0.0.1:${address.port}/`,
		{ method: 'POST', body: 'run', signal: controller.signal },
	);

	const pending = response.text();
	controller.abort(new Error('command cancelled'));
	await expect(pending).rejects.toBe(controller.signal.reason);
});
