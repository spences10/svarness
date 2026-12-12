import { track_ended_agents } from '@svarness/app/agent/ended-agents.svelte';
import { run_command } from '@svarness/app/commands/run';
import { bind_session_services } from '@svarness/app/session-services.svelte';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_context } from '@svarness/context';
import { Conversation } from '@svarness/core';
import { open_history } from '@svarness/history';
import { open_database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import { themes } from '@svarness/view';
import { rejects } from 'node:assert/strict';
import {
	mkdtempDisposable,
	realpath,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { twin_launcher } from './twin.ts';

const opened: string[] = [];

function open_session(cwd: string | false = import.meta.dirname) {
	const db = open_database(':memory:');

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'text', delta: 'hello from the terminal' });
			},
		},
	});

	const settings = new Settings();

	const session = bind_session_services(
		chat,
		{
			history: open_history(db),
			telemetry: open_telemetry(db),
			context: open_context(db),
		},
		'/project',
		{
			async list_files() {
				return { entries: [], omitted: false };
			},
			async read(path) {
				return path;
			},
			async codemode() {
				return '';
			},
		},
		cwd ? twin_launcher({ settings, cwd }) : undefined,
		{
			open_url: async () => (opened.push('url'), true),
			copy_text: async () => true,
			read_clipboard: async () => undefined,
		},
	);

	return { db, chat, settings, session };
}

test('/web prints the private URL, serves the live conversation, and stops with the session', async () => {
	const { db, chat, settings, session } = open_session();

	try {
		const result = await run_command(
			'/web',
			chat,
			settings,
			session.services,
		);

		expect(result.kind).toBe('message');
		const text = (result as { text: string }).text;

		const url =
			/http:\/\/127\.0\.0\.1:\d+\/\?token=[0-9a-f]{64}/.exec(
				text,
			)?.[0];

		expect(url).toBeDefined();
		expect(text).toContain('Opened the browser twin');
		expect(opened.length).toBeGreaterThan(0);
		// The same server answers a second /web.
		expect(await session.services.web()).toBe(url!);

		const page = await fetch(url!);
		expect(page.status).toBe(200);
		const cookie = page.headers.get('set-cookie')!.split(';')[0];

		await chat.send('hi');

		const events = await fetch(new URL('/events', url), {
			headers: { cookie },
		});

		const reader = events.body!.getReader();

		const chunk = new TextDecoder().decode(
			(await reader.read()).value,
		);

		expect(chunk).toContain('event: snapshot');
		expect(chunk).toContain('hello from the terminal');
		expect(chunk).toContain(`"theme":{"name":"${themes[0].name}"`);
		await reader.cancel();

		session.dispose();
		await rejects(fetch(url!));
	} finally {
		session.dispose();
		chat.dispose();
		db.close();
	}
});

test('/file reads the decoded workspace path and denies outside paths and symlinks', async () => {
	await using folder = await mkdtempDisposable(
		join(tmpdir(), 'twin-'),
	);

	const cwd = await realpath(folder.path);
	const inside = join(cwd, 'a %20#.md');
	await writeFile(inside, '');
	await symlink(import.meta.filename, join(cwd, 'outside'));
	const { db, chat, session } = open_session(cwd);

	try {
		const url = await session.services.web();

		const cookie = (await fetch(url)).headers
			.get('set-cookie')!
			.split(';')[0];

		const file = (path: string) =>
			fetch(new URL('/file?path=' + path, url), {
				headers: { cookie },
			});

		expect(await (await file('a%20%2520%23.md')).text()).toBe(inside);

		for (const path of ['%2e%2e%2f', import.meta.filename, 'outside'])
			expect((await file(path)).status).toBe(404);
	} finally {
		session.dispose();
		chat.dispose();
		db.close();
	}
});

test('the client bundles inside the terminal process', async () => {
	const { db, chat, session } = open_session();

	try {
		const url = await session.services.web();

		const cookie = (await fetch(url)).headers
			.get('set-cookie')!
			.split(';')[0];

		const bundle = await fetch(new URL('/app.js', url), {
			headers: { cookie },
		});

		expect(bundle.status).toBe(200);
		expect((await bundle.text()).length).toBeGreaterThan(10_000);
	} finally {
		session.dispose();
		chat.dispose();
		db.close();
	}
	// A real Vite build: about 1 s alone, several times that while the
	// other test files compete for the CPU (see apps/web/src/server.test.ts).
}, 30_000);

test('the page changes the same approval preferences and rejects other keys', async () => {
	const { db, chat, settings, session } = open_session();

	try {
		const url = await session.services.web();
		const page = await fetch(url);
		const cookie = page.headers.get('set-cookie')!.split(';')[0];

		const set = (key: string, value: string) =>
			fetch(new URL('/action', url), {
				method: 'POST',
				headers: { cookie, 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'set_approval', key, value }),
			});

		expect((await set('branch_prompt', 'off')).status).toBe(200);
		expect(settings.branch_prompt).toBe('off');
		expect((await set('branch_prompt', 'merge')).status).toBe(400);
		expect((await set('ask_user', 'off')).status).toBe(200);
		expect(settings.ask_user).toBe('off');
		expect((await set('project_trust', 'maybe')).status).toBe(400);
		expect((await set('shell_env', '*')).status).toBe(400);
		expect((await set('edit_mode', 'ask')).status).toBe(400);
	} finally {
		session.dispose();
		chat.dispose();
		db.close();
	}
});

test('the twin hides a panel row, lists both parents’ agents and resumes one as a session', async () => {
	const { db, chat, session } = open_session();
	const { services } = session;
	const history = open_history(db);

	try {
		for (const parent of ['one', 'two']) {
			history.save('/project', parent, [
				{ role: 'user', text: parent },
			]);
			history.save_agent(
				'/project',
				parent,
				parent + '-child',
				'scout',
				[{ role: 'user', text: 'Task for ' + parent }],
			);
		}

		track_ended_agents(services, history, '/project');
		services.resume_session('one');
		const url = await services.web();

		const cookie = (await fetch(url)).headers
			.get('set-cookie')!
			.split(';')[0];

		const get = (path: string) =>
			fetch(new URL(path, url), { headers: { cookie } });

		const hide = await fetch(new URL('/action', url), {
			method: 'POST',
			headers: { cookie, 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'agent_hide', id: 'one-child' }),
		});

		expect(hide.status).toBe(200);
		services.resume_session('two');

		const stale = await fetch(new URL('/action', url), {
			method: 'POST',
			headers: { cookie, 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'agent_hide', id: 'one-child' }),
		});

		expect(stale.status).toBe(409);
		expect(services.ended_agents?.()).toHaveLength(1);
		services.resume_session('one');
		expect(services.ended_agents?.()).toEqual([]);
		const groups = await (await get('/api/history')).json();

		for (const id of ['one', 'two'])
			expect(groups).toContainEqual({
				id,
				title: id,
				agents: [
					{ id: id + '-child', name: 'scout', status: 'ended' },
				],
			});

		const post = (body: { action: string; id: string }) =>
			fetch(new URL('/action', url), {
				method: 'POST',
				headers: { cookie, 'content-type': 'application/json' },
				body: JSON.stringify(body),
			});

		expect(
			(await post({ action: 'resume', id: 'nope' })).status,
		).toBe(409);
		expect(services.current_session()).toBe('one');
		expect(
			(await post({ action: 'resume', id: 'two-child' })).status,
		).toBe(200);
		expect(services.current_session()).toBe('two-child');
		expect(services.saved_agent_name?.()).toBe('scout');
		expect(services.agent_parent?.()).toBe('two');
		expect(chat.messages.map((m) => m.text)).toEqual([
			'Task for two',
		]);
		expect(services.ended_agents?.()).toEqual([]);
	} finally {
		session.dispose();
		chat.dispose();
		db.close();
	}
});

test('/web reports when the browser twin is unavailable', async () => {
	const { db, chat, settings, session } = open_session(false);

	try {
		await rejects(
			run_command('/web', chat, settings, session.services),
			/unavailable/,
		);
	} finally {
		session.dispose();
		chat.dispose();
		db.close();
	}
});
