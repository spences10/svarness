import { temp_folder } from '@svarness/test-support';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test } from 'vite-plus/test';
import { extension_helpers } from './helpers.ts';

test('extension git identity supplies usable commit arguments when local settings are empty', async () => {
	const repo = temp_folder('sandbox-author-');

	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

	git('init', '-q');
	git('config', 'user.name', '');
	git('config', 'user.email', '');
	const author = await extension_helpers().git_identity(repo);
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

test('an extension reads the message and code of a thrown value', () => {
	const helpers = extension_helpers();

	const missing = Object.assign(new Error('gone'), {
		code: 'ENOENT',
	});

	expect([
		helpers.error_text(missing),
		helpers.error_text('plain'),
	]).toEqual(['gone', 'plain']);
	expect([
		helpers.has_code(missing, 'ENOENT'),
		helpers.has_code(missing, 'EPERM'),
		helpers.has_code({ code: 'ENOENT' }, 'ENOENT'),
	]).toEqual([true, false, false]);
});
