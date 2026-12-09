import { Conversation, type ChangeRequest } from '@svarness/core';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import {
	link,
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	create_guardrails,
	create_workspace_tools,
	default_guardrails,
	parse_denylist,
} from './index.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { path_exists } from '@svarness/test-support';

let root: string,
	home: string,
	tools: Awaited<ReturnType<typeof create_workspace_tools>>;

const signal = new AbortController().signal;

// home/
//   .ssh/id_rsa, .ssh/config, .aws/credentials, .env
//   Downloads/some.csv
//   workspace/src/a.txt
beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), 'svarness-guardrails-'));
	root = join(home, 'workspace');
	await mkdir(join(root, 'src'), { recursive: true });
	await mkdir(join(home, '.ssh'));
	await mkdir(join(home, '.aws'));
	await mkdir(join(home, 'Downloads'));
	await writeFile(join(root, 'src/a.txt'), 'inside\n');
	await writeFile(join(home, '.ssh/id_rsa'), 'PRIVATE KEY');
	await writeFile(join(home, '.ssh/config'), 'Host secret');
	await writeFile(join(home, '.aws/credentials'), 'aws_secret');
	await writeFile(join(home, '.env'), 'TOKEN=1');
	await writeFile(join(home, 'Downloads/some.csv'), 'a,b\n1,2\n');
	tools = await create_workspace_tools(root, { home });
});

afterEach(async () => {
	await rm(home, { recursive: true, force: true });
});

const denied = (path: string, root = '/w') =>
	default_guardrails().denied(path, root);

test('the default denylist matches exact names, explicit variants, extensions, nested and anchored entries, ignoring case', () => {
	for (const path of [
		'/w/.env',
		'/w/.env.local',
		'/w/.env.production',
		'/w/secrets',
		'/w/secrets/db.txt',
		'/w/config/credentials',
		'/home/u/.cargo/credentials.toml',
		'/w/key.pem.bak',
		'/w/key.pem~',
		'/w/key.pem.old',
		'/w/tls/server.key',
		'/w/infra/terraform.tfstate.backup',
		'/home/u/.ssh/id_rsa.pub',
		'/w/id_rsa',
		'/w/config/.ENV',
		'/w/prod.env',
		'/w/.ssh',
		'/home/u/.ssh/id_rsa',
		'/home/u/.SSH/known_hosts',
		'/w/id_ed25519.pub',
		'/w/certs/server.pem',
		'/w/server.PEM.bak',
		'/w/.git/config',
		'/home/u/.config/gh/hosts.yml',
		'/home/u/.bash_history',
		'/home/u/.aws/credentials',
		'/proc/self/environ',
		'/dev/stdin',
		'/w/infra/terraform.tfstate',
	])
		expect([path, denied(path)]).toEqual([path, true]);

	for (const path of [
		'/w/src/env.ts',
		'/w/.github/workflows/ci.yml',
		'/w/.gitignore',
		'/w/keys.md',
		'/w/monkey.keys',
		'/w/README.md',
		'/home/u/Downloads/some.csv',
		'/w/gh/hosts.yml',
		'/w/docs/proc/notes.md',
		// Ordinary source that only resembles a secret name.
		'/w/src/secrets.ts',
		'/w/src/secret.ts',
		'/w/secret-manager/index.ts',
		'/w/credentials.test.ts',
		'/w/src/credential.ts',
		'/w/gcloud-utils/x.ts',
		'/w/keyrings.md',
		'/w/auth.json.example',
		'/w/kubeconfig.md',
		'/w/environment.ts',
		'/w/.envoy/config.yaml',
		'/w/src/keyboard.key.ts',
		// Committed templates of env files.
		'/w/.env.example',
		'/w/.env.sample',
		'/w/.ENV.Template',
	])
		expect([path, denied(path)]).toEqual([path, false]);
});

test('the whole real path is matched, the folders above the workspace included', () => {
	const root = '/home/u/.ssh';
	expect(denied('/home/u/.ssh/id_rsa', root)).toBe(true);
	expect(denied('/home/u/.ssh/notes.txt', root)).toBe(true);
	// Only an exact folder name counts: secrets-app is an ordinary workspace.
	expect(
		denied(
			'/home/u/repos/secrets-app/src/a.ts',
			'/home/u/repos/secrets-app',
		),
	).toBe(false);
	expect(denied('/home/u/secrets/src/a.ts', '/home/u/secrets')).toBe(
		true,
	);
	expect(
		default_guardrails().denied(
			'/home/u/.config/gh/a',
			'/home/u/.config',
		),
	).toBe(true);
	expect(
		default_guardrails().denied('/proc/1/environ', '/proc/1'),
	).toBe(true);
});

test('a workspace launched inside a denied folder exposes nothing', async () => {
	const ssh = join(home, '.ssh');
	const inside = await create_workspace_tools(ssh, { home });

	for (const path of ['id_rsa', 'config', join(ssh, 'id_rsa')])
		await rejects(inside.read(path, signal), {
			message: /not readable by policy/,
		});
	await rejects(inside.list('.', signal));
	await rejects(inside.writer.resolve('new.txt', signal));
	await rejects(inside.writer.snapshot('id_rsa', signal));
	await rejects(inside.writer.write('new.txt', null, 'x', signal));
	expect(await path_exists(join(ssh, 'new.txt'))).toBe(false);
	// A symlinked workspace resolves to the same real path.
	await symlink(ssh, join(home, 'plain'));

	const linked = await create_workspace_tools(join(home, 'plain'), {
		home,
	});

	await rejects(linked.read('id_rsa', signal));
});

test('the denylist setting adds entries and ! removes defaults', () => {
	expect(parse_denylist(' *.csv, notes/private\n,!.git ')).toEqual([
		'*.csv',
		'notes/private',
		'!.git',
	]);

	const policy = create_guardrails({
		deny: ['*.csv', 'notes/private', '!.git'],
	});

	expect(policy.denied('/w/data/x.csv', '/w')).toBe(true);
	expect(policy.denied('/w/notes/private/a.md', '/w')).toBe(true);
	expect(policy.denied('/w/notes/a.md', '/w')).toBe(false);
	expect(policy.denied('/w/.git/config', '/w')).toBe(false);
	expect(policy.denied('/w/.env', '/w')).toBe(true);
	// Entries with .. cannot widen anything.
	expect(
		create_guardrails({ deny: ['..'] }).denied('/w/a', '/w'),
	).toBe(false);
});

test('rule 1: reads work outside the workspace by absolute, relative and ~/ paths', async () => {
	const csv = 'a,b\n1,2\n';
	expect(
		await tools.read(join(home, 'Downloads/some.csv'), signal),
	).toBe(csv);
	expect(await tools.read('../Downloads/some.csv', signal)).toBe(csv);
	expect(await tools.read('~/Downloads/some.csv', signal)).toBe(csv);
	expect(await tools.list('~/Downloads', signal)).toBe('some.csv');
	expect(await tools.list('..', signal)).toBe(
		'Downloads/\nworkspace/',
	);
	expect(
		await tools.codemode(
			"return await tools.read({path:'~/Downloads/some.csv'})",
			signal,
		),
	).toBe(csv);
});

test('rule 1: the denylist holds against traversal, case, symlinks and hard links', async () => {
	await symlink(join(home, '.ssh/id_rsa'), join(root, 'notes.txt'));
	await symlink(join(home, '.ssh'), join(root, 'keys'));
	await symlink(home, join(root, 'up'));
	await symlink('src/a.txt', join(root, '.env'));
	await link(join(home, '.ssh/config'), join(root, 'public.txt'));
	await link(join(home, '.aws/credentials'), join(home, 'creds.txt'));
	await mkdir(join(home, '.SSH'));
	await writeFile(join(home, '.SSH/id_rsa'), 'PRIVATE KEY');

	for (const path of [
		join(home, '.ssh/id_rsa'),
		'~/.ssh/id_rsa',
		'../.ssh/id_rsa',
		'src/../../.ssh/id_rsa',
		'..//.ssh//./id_rsa',
		'~/Downloads/../.ssh/id_rsa',
		'../.SSH/id_rsa',
		'../.aws/credentials',
		'~/.env',
		// A harmless name whose real path is a secret.
		'notes.txt',
		'keys/id_rsa',
		'up/.ssh/id_rsa',
		// A secret name whose target is harmless is still refused.
		'.env',
		// Hard links: a second name for a secret file.
		'public.txt',
		'../creds.txt',
		'/proc/self/environ',
		'/proc/self/cwd/src/a.txt',
		'/dev/fd/0',
	]) {
		const failed = await tools.read(path, signal).then(
			(text) => `read ${path}: ${text}`,
			() => undefined,
		);

		expect(failed).toBeUndefined();
	}

	for (const path of ['~/.ssh', 'keys', '../.aws', '/proc/self'])
		await rejects(tools.list(path, signal));
	// Listings hide denylisted names.
	expect(await tools.list('~', signal)).toBe(
		'Downloads/\ncreds.txt\nworkspace/',
	);
	await rejects(
		tools.codemode(
			"return await tools.read({path:'keys/id_rsa'})",
			signal,
		),
		{ message: /not readable by policy/ },
	);
});

test('rule 1: a configured denylist applies on the next call', async () => {
	let deny: string[] = [];

	const configured = await create_workspace_tools(root, {
		guardrails: () => create_guardrails({ deny }),
		home,
	});

	expect(await configured.read('~/Downloads/some.csv', signal)).toBe(
		'a,b\n1,2\n',
	);
	deny = ['*.csv'];
	await rejects(configured.read('~/Downloads/some.csv', signal), {
		message: /not readable by policy/,
	});
	expect(await configured.list('~/Downloads', signal)).toBe(
		'(no visible entries)',
	);
	await rejects(
		configured.writer.resolve('~/Downloads/new.csv', signal),
	);
	expect(configured.denied('data/x.csv')).toBe(true);
});

test('the writer resolves inside paths to workspace-relative and outside paths to absolute, reviewed', async () => {
	const { writer } = tools;
	await symlink(home, join(root, 'up'));
	await symlink('src', join(root, 'code'));
	await symlink('src/a.txt', join(root, 'alias'));
	expect(await writer.resolve('src/a.txt', signal)).toEqual({
		path: 'src/a.txt',
		review: false,
	});
	expect(await writer.resolve('code/new/b.txt', signal)).toEqual({
		path: 'src/new/b.txt',
		review: false,
	});
	expect(await writer.resolve('alias', signal)).toEqual({
		path: 'src/a.txt',
		review: false,
	});
	expect(await writer.resolve(join(root, 'x.txt'), signal)).toEqual({
		path: 'x.txt',
		review: false,
	});
	const outside = join(home, 'Downloads/out.csv');

	for (const path of [
		'../Downloads/out.csv',
		'~/Downloads/out.csv',
		outside,
		'up/Downloads/out.csv',
		'src/../../Downloads/out.csv',
	])
		expect(await writer.resolve(path, signal)).toEqual({
			path: outside,
			review: true,
		});

	for (const path of [
		'~/.ssh/authorized_keys',
		'up/.ssh/authorized_keys',
		'../.env',
		'.env',
		'.',
		'src/',
		'src/..',
		'~',
	])
		await rejects(writer.resolve(path, signal));
});

// A model that makes the given change requests in order.
function scripted(...requests: ChangeRequest[]) {
	const results: string[] = [];

	return {
		results,
		async reply(input: {
			on_change?: (r: ChangeRequest) => Promise<string>;
		}) {
			for (const request of requests)
				results.push(await input.on_change!(request));
		},
	};
}

// Resolves once the conversation waits for review of a change other than
// `previous`, with that change's path.
async function review(chat: Conversation, previous?: string) {
	for (
		let i = 0;
		i < 500 && (!chat.pending || chat.pending.path === previous);
		i++
	)
		await sleep(5);

	return chat.pending?.path;
}

test('rule 2: writes inside the workspace follow the edit mode', async () => {
	const auto = scripted({ path: 'src/b.txt', contents: 'b' });
	await new Conversation({
		model: auto,
		writer: tools.writer,
		mode: 'auto',
	}).send('go');
	expect(auto.results).toEqual(['Created src/b.txt.']);

	const ask = scripted({ path: 'src/c.txt', contents: 'c' });

	const chat = new Conversation({
		model: ask,
		writer: tools.writer,
		mode: 'ask',
	});

	const turn = chat.send('go');
	expect(await review(chat)).toBe('src/c.txt');
	chat.approve();
	await turn;
	expect(await readFile(join(root, 'src/c.txt'), 'utf8')).toBe('c');
});

test('rule 3: writes outside the workspace are reviewed even in auto mode, and after approve all', async () => {
	await symlink(home, join(root, 'up'));

	const model = scripted(
		{ path: '~/Downloads/one.txt', contents: '1' },
		{ path: 'up/Downloads/two.txt', contents: '2' },
		{ path: 'src/inside.txt', contents: 'in' },
		{ path: '../three.txt', contents: '3' },
		{ path: '~/.ssh/authorized_keys', contents: 'ssh-ed25519 x' },
	);

	const chat = new Conversation({
		model,
		writer: tools.writer,
		mode: 'auto',
	});

	const turn = chat.send('go');
	expect(await review(chat)).toBe(join(home, 'Downloads/one.txt'));
	chat.decline();
	expect(await review(chat, join(home, 'Downloads/one.txt'))).toBe(
		join(home, 'Downloads/two.txt'),
	);
	chat.approve_all();
	// approve_all switches to auto but outside writes still ask.
	expect(await review(chat, join(home, 'Downloads/two.txt'))).toBe(
		join(home, 'three.txt'),
	);
	chat.approve();
	await turn;
	expect(model.results).toEqual([
		expect.stringContaining('declined'),
		`Created ${join(home, 'Downloads/two.txt')}.`,
		'Created src/inside.txt.',
		`Created ${join(home, 'three.txt')}.`,
		expect.stringContaining('secrets denylist'),
	]);
	expect((await readdir(join(home, 'Downloads'))).sort()).toEqual([
		'some.csv',
		'two.txt',
	]);
	expect(await path_exists(join(home, '.ssh/authorized_keys'))).toBe(
		false,
	);
	expect(chat.messages.at(-1)!.changes!.map((c) => c.status)).toEqual(
		['declined', 'applied', 'applied', 'applied'],
	);
});

test('rule 3: a folder swapped for a symlink after review cannot redirect the write', async () => {
	const { writer } = tools;
	const target = await writer.resolve('src/new.txt', signal);
	expect(target).toEqual({ path: 'src/new.txt', review: false });
	// The folder becomes a symlink to outside after the auto-mode decision.
	await rm(join(root, 'src'), { recursive: true });
	await symlink(home, join(root, 'src'));
	await rejects(writer.write(target.path, null, 'x', signal));
	expect(await path_exists(join(home, 'new.txt'))).toBe(false);
});

test('rule 3 setting: with review_outside off, outside writes follow the edit mode', async () => {
	const policy = create_guardrails({ review_outside: false });
	expect(policy.always_review('/elsewhere/a', '/w')).toBe(false);
	expect(policy.denied('/elsewhere/.env', '/w')).toBe(true);

	const relaxed = await create_workspace_tools(root, {
		guardrails: () => policy,
		home,
	});

	expect(
		await relaxed.writer.resolve('~/Downloads/out.txt', signal),
	).toEqual({ path: join(home, 'Downloads/out.txt'), review: false });

	const auto = scripted({
		path: '~/Downloads/out.txt',
		contents: 'o',
	});

	await new Conversation({
		model: auto,
		writer: relaxed.writer,
		mode: 'auto',
	}).send('go');
	expect(auto.results).toEqual([
		`Created ${join(home, 'Downloads/out.txt')}.`,
	]);

	const ask = scripted({
		path: '~/Downloads/two.txt',
		contents: '2',
	});

	const chat = new Conversation({
		model: ask,
		writer: relaxed.writer,
		mode: 'ask',
	});

	const turn = chat.send('go');
	expect(await review(chat)).toBe(join(home, 'Downloads/two.txt'));
	chat.decline();
	await turn;
	expect(await path_exists(join(home, 'Downloads/two.txt'))).toBe(
		false,
	);
});

test('rule 5: hard-linked files read inside node_modules only, never written, denylist still applies', async () => {
	const store = join(home, 'store');
	const pkg = join(root, 'node_modules/pkg');
	await mkdir(store, { recursive: true });
	await mkdir(pkg, { recursive: true });
	await writeFile(join(store, 'index.js'), 'export {};\n');
	await link(join(store, 'index.js'), join(pkg, 'index.js'));
	await writeFile(join(store, 'key'), 'PRIVATE KEY');
	await link(join(store, 'key'), join(pkg, 'server.pem'));
	await link(join(store, 'key'), join(root, 'src/copy.txt'));
	await link(join(store, 'key'), join(home, 'Downloads/copy.txt'));
	expect(await tools.read('node_modules/pkg/index.js', signal)).toBe(
		'export {};\n',
	);
	// The denylist still applies inside node_modules.
	await rejects(tools.read('node_modules/pkg/server.pem', signal), {
		message: /not readable by policy/,
	});

	// Elsewhere a hard link is refused, inside or outside the workspace.
	for (const path of ['src/copy.txt', '~/Downloads/copy.txt'])
		await rejects(tools.read(path, signal), {
			message: /multiple or removed links/,
		});
	// Both the named and the real path must be in node_modules.
	await symlink(join(home, 'Downloads'), join(pkg, 'dl'));
	await rejects(tools.read('node_modules/pkg/dl/copy.txt', signal), {
		message: /multiple or removed links/,
	});
	await symlink(pkg, join(root, 'pkg-link'));
	await rejects(tools.read('pkg-link/index.js', signal), {
		message: /multiple or removed links/,
	});
	// Writes never go through a hard link, even in node_modules.
	const { writer } = tools;

	const target = await writer.resolve(
		'node_modules/pkg/index.js',
		signal,
	);

	await rejects(writer.snapshot(target.path, signal));
	await rejects(
		writer.write(target.path, 'export {};\n', 'changed', signal),
	);
	await rejects(writer.remove(target.path, 'export {};\n', signal));
	expect(await readFile(join(store, 'index.js'), 'utf8')).toBe(
		'export {};\n',
	);
});

test('ordinary source with secret-like names stays readable; real secrets stay denied', async () => {
	const app = join(home, 'repos/secrets-app');

	const files: Record<string, string> = {
		'src/secrets.ts': 'export {};\n',
		'credentials.test.ts': 'test;\n',
		'gcloud-utils/x.ts': 'x;\n',
		'secret-manager/index.ts': 'm;\n',
		'.env.example': 'TOKEN=\n',
		'.env': 'TOKEN=1\n',
		'.env.local': 'TOKEN=2\n',
		'keys/id_rsa.pub': 'ssh-rsa x\n',
		'certs/key.pem.bak': 'KEY\n',
		'secrets/db.txt': 'pw\n',
	};

	for (const [path, text] of Object.entries(files)) {
		await mkdir(join(app, path, '..'), { recursive: true });
		await writeFile(join(app, path), text);
	}

	// secrets-app is the workspace root, and it is not denied.
	const project = await create_workspace_tools(app, { home });

	for (const path of [
		'src/secrets.ts',
		'credentials.test.ts',
		'gcloud-utils/x.ts',
		'secret-manager/index.ts',
		'.env.example',
	])
		expect(await project.read(path, signal)).toBe(files[path]);

	for (const path of [
		'.env',
		'.env.local',
		'keys/id_rsa.pub',
		'certs/key.pem.bak',
		'secrets/db.txt',
		'~/.aws/credentials',
	])
		await rejects(project.read(path, signal), {
			message: /not readable by policy/,
		});
	await rejects(project.list('secrets', signal));
	expect((await project.list('.', signal)).split('\n')).toEqual([
		'.env.example',
		'certs/',
		'credentials.test.ts',
		'gcloud-utils/',
		'keys/',
		'secret-manager/',
		'src/',
	]);
	expect(
		await project.writer.resolve('.env.example', signal),
	).toEqual({ path: '.env.example', review: false });
});

test('agent skills and context files can be read, in the workspace and in the home folder', () => {
	for (const path of [
		'/w/.agents/skills/release/SKILL.md',
		'/w/AGENTS.md',
		'/w/CLAUDE.md',
		'/home/u/.agents/skills/release/SKILL.md',
		'/home/u/.agents/AGENTS.md',
	])
		expect([path, denied(path)]).toEqual([path, false]);
});
