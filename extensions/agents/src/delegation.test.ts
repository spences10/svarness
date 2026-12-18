import { randomUUID } from 'node:crypto';
import type {
	ExtensionAgent as Agent,
	BranchPort,
	ExtensionAgentProvider,
	ExtensionAgentSupport,
	ExtensionContext,
	ExtensionFeedRow,
	ExtensionSetting,
	ExtensionSettingsGroup,
	ExtensionSlashCommand,
	ExtensionTool,
	ExtensionAgentHost as Host,
	Mail,
} from 'svarness';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { BranchDesk } from './branch-desk.ts';
import register from './extension.ts';
import * as channel from './peer-channel.ts';
import { Team } from './team.ts';

const support: ExtensionAgentSupport = {
	coordinator: 'coordinator',
	everyone: 'all',
	system: 'system',
	agent_tools: ['write', 'shell', 'views', 'recall', 'extensions'],
	post_kinds: ['status', 'message', 'question'],
	peer_names: {
		list: 'session_list',
		send: 'session_send',
		inbox: 'session_inbox',
	},
	peer_text_limit: 1500,
	delivered_text: (mail) => `${mail.id} ${mail.text}`,
	with_commands: (text) => text,
};

function coordinator_queue(): Host['coordinator'] {
	const queued = new Set<Mail>();
	return {
		get pending() {
			return Array.from(queued, (mail) => ({ mail }));
		},
		deliver: (mail) => void queued.add(mail),
		interrupt: () => queued.clear(),
		detach: () => [],
		take(matches) {
			const ready = [...queued].filter((m) => !matches || matches(m));
			for (const mail of ready) queued.delete(mail);
			return ready;
		},
	};
}

type Script = (
	agent: Agent,
	tools: ExtensionTool[],
	signal: AbortSignal,
	input: string,
) => Promise<string>;

// The provider owns scheduling and routing. This host only executes the scripted turns.
function scripted_host(
	script: Script,
	slots: number,
	open_workspace?: Host['open_workspace'],
): Host {
	const agents: Agent[] = [];
	return {
		agents,
		limit: () => slots,
		coordinator: coordinator_queue(),
		open_workspace,
		create(spec, tools, workspace, bind) {
			const workers = scripted_host(script, slots, open_workspace);
			const child = bind?.(workers);
			const controller = new AbortController();
			const { promise: closed, resolve } =
				Promise.withResolvers<void>();
			let result: Agent['result'];
			let status: Agent['status'] = 'queued';
			let input = spec.task;
			let text = '';
			const dispose = () => {
				if (controller.signal.aborted) return;
				controller.abort();
				if (status !== 'failed') status = 'stopped';
				void Promise.resolve(child?.dispose())
					.then(() => workspace?.close())
					.then((closed) => {
						result = closed;
						resolve();
					});
			};
			const agent: Agent = {
				...spec,
				notes: [],
				closed,
				prompt_branch: false,
				dismissed: false,
				get result() {
					return result;
				},
				get status() {
					if (status === 'idle' && workers.coordinator.pending.length)
						return 'queued';
					return status;
				},
				get active() {
					return status === 'running';
				},
				get finished() {
					return controller.signal.aborted;
				},
				get accepts_messages() {
					return !controller.signal.aborted;
				},
				get report() {
					return { text };
				},
				get error() {
					return status === 'failed' ? text : undefined;
				},
				deliver(message, _mail, receipt) {
					if (this.finished) return false;
					input = message;
					status = 'queued';
					receipt?.('steer');
					return true;
				},
				async run() {
					status = 'running';
					try {
						text = await script(
							agent,
							[...tools, ...(child?.tools ?? [])],
							controller.signal,
							workers.coordinator.take()[0]?.text ?? input,
						);
						if (status === 'running') status = 'idle';
					} catch (error) {
						text = String(error);
						status = 'failed';
						dispose();
					}
				},
				stop: dispose,
				finish: dispose,
				dispose,
			};
			agents.push(agent);
			return agent;
		},
	};
}

function setup_team(
	script: Script,
	slots = 1,
	open?: Host['open_workspace'],
) {
	const team = new Team(scripted_host(script, slots, open), support);
	onTestFinished(() => team.dispose());
	return team;
}

const signal = new AbortController().signal;

function registered_provider(saved?: Record<string, string>) {
	let provider!: ExtensionAgentProvider;
	let command!: ExtensionSlashCommand;
	let unload!: () => void;
	const emit = vi.fn();
	const session = new AbortController();
	const select = vi.fn<ExtensionContext['ui']['select']>();
	const ui = vi.fn((_signal: AbortSignal) => ({ select }));

	const group = vi.fn<(group: ExtensionSettingsGroup) => void>();
	const setting = vi.fn((field: ExtensionSetting) => {
		expect(provider).toBeDefined();
		return () => saved?.[field.key] ?? field.default;
	});

	register({
		settings_groups: saved ? true : undefined,
		register_settings_group: group,
		register_setting: setting,
		ui,
		events: { emit, on: vi.fn() },
		on: vi.fn((event, listener) => {
			if (event === 'session_start')
				listener({ signal: session.signal });
		}),
		helpers: {
			redact: (text) => text.replaceAll('synthetic-secret', '***'),
		},
		register_agents: (create) => {
			provider = create(support);
		},
		register_command: (item) => {
			if (item.name === 'agent-tree') command = item;
		},
		on_dispose: (dispose) => {
			unload = dispose;
		},
	});

	onTestFinished(() => {
		unload();
	});

	return {
		provider,
		command,
		unload,
		emit,
		session,
		ui,
		select,
		group,
		setting,
	};
}

test('older hosts keep their own controls and concurrency reader', () => {
	const { provider, group, setting } = registered_provider();
	const team = provider.create(scripted_host(vi.fn(), 2));
	onTestFinished(() => team.dispose());
	expect(group).not.toHaveBeenCalled();
	expect(setting).not.toHaveBeenCalled();
	expect(team.limit).toBe(2);
});

test('the Agents group keeps both defaults and all choices', () => {
	const { provider, group, setting } = registered_provider({});
	const team = provider.create(scripted_host(vi.fn(), 1));
	onTestFinished(() => team.dispose());
	expect(group).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ label: 'Agents' }),
	);
	const key = group.mock.calls[0][0].key;
	expect(setting.mock.calls.map(([field]) => field)).toMatchObject([
		{
			group: key,
			key: 'agent_limit',
			label: 'Agents at once',
			default: '4',
			options: ['1', '2', '4', '8'].map((value) => ({ value })),
		},
		{
			group: key,
			key: 'branch_prompt',
			label: 'Finished branch',
			default: 'on',
			options: [
				{ value: 'on', label: 'Pull request, else ask' },
				{ value: 'off', label: 'Keep the branch' },
			],
		},
	]);
	expect(team.limit).toBe(4);
});

test('saved concurrency queues work and later starts use the live limit', async () => {
	const saved = { agent_limit: '1' };
	const { provider } = registered_provider(saved);
	const work = Promise.withResolvers<string>();
	const team = provider.create(scripted_host(() => work.promise, 4));
	onTestFinished(() => team.dispose());
	team.spawn({ name: 'first', task: 'run' });
	const second = team.spawn({ name: 'second', task: 'wait' });
	expect(second.status).toBe('queued');
	saved.agent_limit = '2';
	const third = team.spawn({ name: 'third', task: 'wait' });
	expect(second.status).toBe('running');
	expect(third.status).toBe('queued');
	work.resolve('done');
	await team.wait(['third'], 1000, signal);
	expect(third.status).toBe('idle');
});

test('session operations bind to the provider’s reserved tools', () => {
	const { provider } = registered_provider();
	const { agents, peers } = provider.bindings!;
	const spec = { name: 'ana', task: 'check', tools: ['shell'] };
	const calls = [
		agents.spawn(spec),
		agents.send('ana', 'ready?'),
		agents.wait(['ana'], 3),
		agents.stop('ana'),
		agents.read('m1'),
		peers.list(),
		peers.send('session', 'hi'),
		peers.inbox(),
	];
	expect(calls).toStrictEqual([
		{ name: 'agent_spawn', input: spec },
		{ name: 'agent_send', input: { to: 'ana', message: 'ready?' } },
		{
			name: 'agent_wait',
			input: { names: ['ana'], timeout_seconds: 3 },
		},
		{ name: 'agent_stop', input: { name: 'ana' } },
		{ name: 'agent_read', input: { id: 'm1' } },
		{ name: 'session_list', input: {} },
		{ name: 'session_send', input: { to: 'session', text: 'hi' } },
		{ name: 'session_inbox', input: {} },
	]);
	expect(agents.wait().input).toStrictEqual({});
	expect(provider.tool_names.toSorted()).toEqual(
		calls.map((call) => call.name).sort(),
	);
});

test.each([
	['', ''],
	[
		'tail',
		'…\n[1500 of 1504 characters. agent_read({"id":"m1"}) returns the rest.]',
	],
])(
	'queue and wait preview 1500 characters plus %j and keep the full message for read',
	async (tail, hint) => {
		const host = scripted_host(vi.fn(), 1);
		const deliver = vi.spyOn(host.coordinator, 'deliver');
		const team = new Team(host, {
			...support,
			with_commands: (text, mail) =>
				text + ' commands:' + mail.commands?.length,
		});
		onTestFinished(() => team.dispose());
		const prefix = 'x'.repeat(1500);
		const mail = team.post('ana', {
			kind: 'result',
			text: prefix + tail,
			commands: [
				{
					command: 'lint',
					cwd: '.',
					status: 'done',
					output: 'private',
				},
			],
		});
		const preview = 'm1 ' + prefix + hint;
		expect(deliver).toHaveBeenCalledExactlyOnceWith(
			mail,
			preview,
			mail,
			expect.any(Function),
		);
		const tools = team.tools();
		const wait = tools.find((tool) => tool.name === 'agent_wait')!;
		expect((await wait.run({}, signal)).text).toContain(
			preview + ' commands:1',
		);
		expect(host.coordinator.pending).toEqual([]);
		const read = tools.find((tool) => tool.name === 'agent_read')!;
		expect((await read.run({ id: mail.id }, signal)).text).toContain(
			prefix + tail + ' commands:1',
		);
		expect(await team.wait(undefined, 1000, signal)).toEqual([]);
	},
);

test('a long reply steers its sender once with the parent mailbox address', async () => {
	const inputs: string[] = [];
	const team = setup_team(async (_, _tools, _signal, input) => {
		inputs.push(input);
		return 'ready';
	});
	team.spawn({ name: 'ana', task: 'check' });
	const [result] = await team.wait(undefined, 1000, signal);
	const reply = team.send(undefined, 'a'.repeat(1501), result.id);
	await team.wait(undefined, 1000, signal);
	expect(reply).toMatchObject({
		to: 'ana',
		reply_to: result.id,
		deliveries: [{ recipient: 'ana', outcome: 'steer' }],
	});
	expect(inputs).toEqual([
		'check',
		expect.stringContaining(
			'agent_read({"id":"m2","scope":"parent"})',
		),
	]);
});

function activity_team(script: Script) {
	const { provider, emit, session } = registered_provider();
	const host = scripted_host(script, 1);
	host.current = () => true;
	const team = provider.create(host);
	onTestFinished(() => team.dispose());
	const tool = team.tools().find((t) => t.name === 'agent_spawn')!;

	return {
		emit,
		session,
		team,
		host,
		spawn: (name: string, activity_ref?: string) =>
			tool.run(
				{
					name,
					task: 'Private instruction',
					...(activity_ref && { activity_ref }),
				},
				signal,
			),
	};
}

test('activity is opt-in, bound to the first delegated turn, and carries no worker data', async () => {
	const { emit, spawn, team } = activity_team(
		async () => 'private result',
	);
	await spawn('personal');
	await team.wait(['personal'], 1000, signal);
	expect(emit).not.toHaveBeenCalled();

	for (const name of ['first', 'second']) {
		await spawn(name, 'opaque');
		await team.wait([name], 1000, signal);
		team.send(name, 'Private follow-up');
		await team.wait([name], 1000, signal);
	}

	const first = emit.mock.calls[0][1].run;
	const second = emit.mock.calls[2][1].run;
	expect(first).not.toBe(second);
	expect(emit.mock.calls).toEqual(
		[first, second].flatMap((run) => [
			['agents:activity', { ref: 'opaque', run, state: 'started' }],
			['agents:activity', { ref: 'opaque', run, state: 'finished' }],
		]),
	);
});

test('stopped queued work stays silent and started turns distinguish stop from failure', async () => {
	const { emit, spawn, team } = activity_team(
		async ({ name }, _tools, active) => {
			if (name === 'error') throw new Error('private failure');
			await new Promise<void>((resolve) =>
				active.addEventListener('abort', () => resolve(), {
					once: true,
				}),
			);
			return 'stopped';
		},
	);
	await spawn('busy', 'active');
	await spawn('waiting', 'cancelled');
	team.stop('waiting');
	await spawn('error', 'failure');
	expect(emit).toHaveBeenCalledOnce();
	team.stop('busy');
	await team.wait(['error'], 1000, signal);
	expect(
		emit.mock.calls.map(([, event]) => [event.ref, event.state]),
	).toEqual([
		['active', 'started'],
		['active', 'stopped'],
		['failure', 'started'],
		['failure', 'failed'],
	]);
});

test('an inactive team cannot emit a start or an orphaned finish after resume', async () => {
	const pending = Promise.withResolvers<string>();
	const { host, spawn, team, emit } = activity_team(
		async () => pending.promise,
	);
	host.current = () => false;
	await spawn('lead', 'opaque');
	host.current = () => true;
	pending.resolve('done');
	await team.wait(undefined, 1000, signal);
	expect(emit).not.toHaveBeenCalled();
});

test('a nested spawn cannot opt in and a switched session receives no late outcome', async () => {
	const pending = Promise.withResolvers<string>();
	const { emit, spawn, team, session } = activity_team(
		async () => pending.promise,
	);
	await spawn('lead', 'opaque');
	const workers = (team as Team).workers('lead')!;
	const nested = workers
		.tools()
		.find((t) => t.name === 'agent_spawn')!;
	expect(nested.parameters.properties).not.toHaveProperty(
		'activity_ref',
	);
	await nested.run(
		{ name: 'nested', task: 'private', activity_ref: 'hidden' },
		signal,
	);
	session.abort();
	pending.resolve('done');
	await team.wait(['lead'], 1000, signal);
	await team.wait(['lead'], 1000, signal);
	expect(emit).toHaveBeenCalledOnce();
	expect(emit.mock.calls[0][1]).toMatchObject({
		ref: 'opaque',
		state: 'started',
	});
});

function tree_command() {
	vi.useFakeTimers();
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const { provider, command, unload } = registered_provider();

	function open() {
		const controller = new AbortController();
		const publish =
			vi.fn<(rows?: readonly ExtensionFeedRow[]) => void>();
		let close!: () => void;

		const panel: ExtensionContext['ui']['panel'] = async (prompt) => {
			if (prompt.kind !== 'feed')
				throw new Error('Expected a live feed');
			close = prompt.subscribe(publish);
			return undefined;
		};

		void command.run('', {
			signal: controller.signal,
			ui: { panel },
		} as ExtensionContext);

		return {
			close,
			cancel: () => controller.abort(),
			publish,
			rows: () => publish.mock.calls.at(-1)?.[0],
		};
	}

	return { provider, open, unload };
}

test('only the named child can send to its delegated peer and still report to its parent', async () => {
	const send = vi.fn(async () => {});
	const connection = vi
		.spyOn(channel, 'open_peer_channel')
		.mockReturnValue({
			list: vi.fn(),
			send,
			close: vi.fn(),
		});
	onTestFinished(() => connection.mockRestore());
	const { provider } = registered_provider();
	const owner = {
		id: randomUUID(),
		name: 'owner',
		workspace: '/project',
	};
	const to = randomUUID();
	const inbox = provider.peers({
		self: () => owner,
		parse_identity: vi.fn(),
		parse_letter: vi.fn(),
		record: vi.fn(),
		queue: {
			pending: [],
			deliver: vi.fn(),
			take: vi.fn(),
			interrupt: vi.fn(),
			detach: () => [],
		},
	});
	onTestFinished(() => inbox.close());
	const grants = new Map<string, ExtensionTool[]>();
	const host = scripted_host(
		async ({ name, task }, tools, signal, input) => {
			grants.set(name, tools);
			if (name !== 'greeter' || input !== task) return 'No relay';
			const direct = tools.find(
				(tool) => tool.name === 'session_send',
			)!;
			const receipt = await direct.run({ text: 'hi' }, signal);
			return 'Parent result: ' + receipt.text;
		},
		2,
	);
	host.current = () => true;
	const team = provider.create(host);
	onTestFinished(() => team.dispose());
	const spawn = team
		.tools()
		.find((tool) => tool.name === 'agent_spawn')!;
	const input = { name: 'greeter', task: 'say hello' };
	expect(
		(
			await spawn.run(
				{ ...input, session_send_to: 'not an ID' },
				signal,
			)
		).is_error,
	).toBe(true);
	await spawn.run({ ...input, session_send_to: to }, signal);
	expect(await team.wait(undefined, 1000, signal)).toMatchObject([
		{
			from: 'greeter',
			text: `Parent result: Received by session ${to}.`,
		},
	]);
	expect(send).toHaveBeenCalledExactlyOnceWith(
		to,
		'hi',
		expect.any(AbortSignal),
		'greeter',
	);
	const child = grants.get('greeter')!;
	const peer_tools = (tools: ExtensionTool[]) =>
		tools.filter((t) => t.name.startsWith('session_'));
	const [direct] = peer_tools(child);
	expect(peer_tools(child)).toHaveLength(1);
	expect(
		(
			await direct.run(
				{ text: 'elsewhere', to: randomUUID() },
				signal,
			)
		).is_error,
	).toBe(true);
	const nested = child.find((tool) => tool.name === 'agent_spawn')!;
	expect(nested.parameters.properties).not.toHaveProperty(
		'session_send_to',
	);
	expect(
		(await nested.run({ ...input, session_send_to: to }, signal))
			.is_error,
	).toBe(true);
	await nested.run({ name: 'worker', task: 'read' }, signal);
	await spawn.run({ name: 'ordinary', task: 'relay' }, signal);
	expect(peer_tools(grants.get('worker')!)).toEqual([]);
	expect(peer_tools(grants.get('ordinary')!)).toEqual([]);
	expect(send).toHaveBeenCalledOnce();
	send.mockRejectedValueOnce(new Error('Recipient is not online.'));
	expect(await direct.run({ text: 'again' }, signal)).toEqual({
		is_error: true,
		text: 'Recipient is not online.',
	});
	inbox.switch_session(false);
	owner.id = randomUUID();
	inbox.switch_session(true);
	expect(
		await direct.run({ text: 'wrong sender' }, signal),
	).toMatchObject({ is_error: true, text: 'Session changed.' });
	expect(send).toHaveBeenCalledTimes(2);
});

test('/agent-tree distinguishes same-named workers and follows state without reading mail', async () => {
	const { provider, open } = tree_command();
	const work = Promise.withResolvers<string>();
	const host = scripted_host(
		async ({ name }) =>
			name === 'reviewer' ? work.promise : 'private answer',
		4,
	);
	host.current = () => true;
	const team = provider.create(host) as Team;
	onTestFinished(() => team.dispose());
	const feed = open();
	expect(feed.rows()).toEqual([]);

	for (const name of ['api', 'web']) {
		team.spawn({ name, task: 'Lead ' + name });
		team.workers(name)!.spawn({
			name: 'reviewer',
			task: 'Check ' + name + ' synthetic-secret',
			call: 'same-call',
		});
	}

	await vi.advanceTimersToNextTimerAsync();
	const rows = feed.rows()!;
	expect(rows.map((row) => row.label)).toEqual([
		'idle · api',
		'running · api › reviewer',
		'idle · web',
		'running · web › reviewer',
	]);
	expect(rows[0].detail).toContain('Spawn call unavailable');
	expect(rows[1].detail).toContain('Spawn call: same-call');
	expect(rows[1].detail).toContain('Check api ***');
	expect(JSON.stringify(rows)).not.toMatch(
		/private answer|synthetic-secret/,
	);
	expect(new Set(rows.map((row) => row.id)).size).toBe(4);
	expect(host.coordinator.pending).toHaveLength(2);
	await vi.advanceTimersToNextTimerAsync();
	expect(feed.publish).toHaveBeenCalledTimes(2);
	work.resolve('review complete');
	await vi.advanceTimersToNextTimerAsync();
	expect(feed.rows()?.[1]).toMatchObject({
		id: rows[1].id,
		label: 'idle · api › reviewer',
	});
	feed.close();
	expect(vi.getTimerCount()).toBe(0);
});

test('/agent-tree never follows a different session and cleans up on cancellation, disposal or unload', async () => {
	const { provider, open, unload } = tree_command();
	let active = 'first';

	function start(name: string) {
		const host = scripted_host(async () => 'ok', 1);
		host.current = () => active === name;
		const team = provider.create(host);
		team.spawn({ name: 'lead', task: name });
		onTestFinished(() => team.dispose());
		return team;
	}

	const first = start('first');
	start('next');
	const initial = open();
	expect(initial.rows()?.[0].detail).toContain('Task: first');
	active = 'next';
	await vi.advanceTimersToNextTimerAsync();
	expect(initial.rows()).toBeUndefined();
	expect(vi.getTimerCount()).toBe(0);
	const other = open();
	expect(other.rows()?.[0].detail).toContain('Task: next');
	other.cancel();
	expect(vi.getTimerCount()).toBe(0);
	active = 'first';
	const resumed = open();
	await first.dispose();
	await vi.advanceTimersToNextTimerAsync();
	expect(resumed.rows()).toBeUndefined();
	active = 'next';
	const last = open();
	unload();
	expect(last.rows()).toBeUndefined();
	expect(vi.getTimerCount()).toBe(0);
});

test.each([1, 2])(
	'two leads route same-named workers independently at concurrency %i',
	async (slots) => {
		const team = setup_team(
			async ({ name, task }, tools, active, input) => {
				const invoke = async (
					tool: string,
					args: Parameters<ExtensionTool['run']>[0],
				) => {
					const matches = tools.filter((t) => t.name === tool);
					expect(matches).toHaveLength(1);
					const result = await matches[0].run(args, active);
					expect(result.is_error, result.text).toBeFalsy();
					return result.text;
				};
				if (name === 'reviewer') {
					if (input !== task) return `checked ${input}`;
					await invoke('post', {
						kind: 'question',
						text: `question ${task}`.padEnd(1501, '?'),
					});
					return 'waiting';
				}
				await invoke('post', {
					kind: 'status',
					text: 'Reviewing ' + name,
				});
				await invoke('agent_spawn', { name: 'reviewer', task: name });
				const wait = () =>
					invoke('agent_wait', {
						names: ['reviewer'],
						timeout_seconds: 1,
					});
				const question = await wait();
				expect(question).toContain(`question ${name}`);
				expect(question).toContain(
					'agent_read({"id":"m1","scope":"workers"})',
				);
				await invoke('agent_send', {
					reply_to: 'm1',
					message: `answer ${name}`,
				});
				let result = await wait();
				if (!result.includes('checked')) result = await wait();
				expect(result).toContain(`answer ${name}`);
				expect(
					await invoke('agent_read', { id: 'm1', scope: 'workers' }),
				).toContain(`question ${name}`);
				const initial = await invoke('agent_read', {
					id: 'm1',
					scope: 'parent',
				});
				expect(initial).toContain('Reviewing api');
				return `summary ${name}`;
			},
			slots,
		);
		for (const name of ['api', 'ui'])
			team.spawn({ name, task: name });
		const reports: Mail[] = [];
		while (reports.length < 2) {
			const next = await team.wait(undefined, 1000, signal);
			expect(next.length).toBeGreaterThan(0);
			reports.push(...next);
		}
		expect(reports.map((m) => m.text).sort()).toEqual([
			'summary api',
			'summary ui',
		]);
		expect(
			team.mailbox.messages.filter((m) => m.kind !== 'status'),
		).toHaveLength(2);
		expect(await team.wait(undefined, 1000, signal)).toEqual([]);
	},
);

test('waiting on an idle lead waits for its worker and returns only the summary', async () => {
	const work = Promise.withResolvers<string>();
	const team = setup_team(async ({ name }, tools, active, input) => {
		if (name === 'worker') return work.promise;
		if (input === 'checked') return 'summary';
		await tools
			.find((t) => t.name === 'agent_spawn')!
			.run({ name: 'worker', task: 'check' }, active);
		return 'delegated';
	});
	team.spawn({ name: 'lead', task: 'delegate' });
	const wait = () => team.wait(['lead'], 1000, signal);
	expect(await wait()).toMatchObject([{ text: 'delegated' }]);
	expect(team.agent('lead')?.status).toBe('idle');
	const next = wait();
	work.resolve('checked');
	expect(await next).toMatchObject([
		{ from: 'lead', text: 'summary' },
	]);
	expect(await wait()).toEqual([]);
});

test('only the immediate lead receives a failed worker result', async () => {
	const team = setup_team(async ({ name }, tools, active) => {
		if (name === 'worker') throw new Error('worker failure');
		const find = (name: string) =>
			tools.find((t) => t.name === name)!;
		await find('agent_spawn').run(
			{ name: 'worker', task: 'fail' },
			active,
		);
		const result = await find('agent_wait').run({}, active);
		expect(result.text).toContain('worker failure');
		return 'lead handled failure';
	});
	team.spawn({ name: 'lead', task: 'handle' });
	const result = await team.wait(undefined, 1000, signal);
	expect(result.map((m) => m.text)).toEqual(['lead handled failure']);
	expect(team.workers('lead')!.mailbox.messages).toHaveLength(1);
});

test('stopping a waiting parent cancels a worker and lets the queued sibling run', async () => {
	const started = Promise.withResolvers<void>();
	const team = setup_team(async ({ name }, tools, active) => {
		if (name === 'sibling') return 'sibling ready';
		if (name === 'slow') {
			started.resolve();
			await new Promise<void>((resolve) =>
				active.addEventListener('abort', () => resolve(), {
					once: true,
				}),
			);
			return 'cancelled';
		}
		await tools
			.find((t) => t.name === 'agent_spawn')!
			.run({ name: 'slow', task: 'hold' }, active);
		await tools.find((t) => t.name === 'agent_wait')!.run({}, active);
		return 'should not be posted';
	});
	team.spawn({ name: 'lead', task: 'delegate' });
	await started.promise;
	team.spawn({ name: 'sibling', task: 'go' });
	expect(team.agent('sibling')?.status).toBe('queued');
	team.stop('lead');
	const result = await team.wait(undefined, 1000, signal);
	expect(result.map((m) => m.text)).toEqual(['sibling ready']);
	expect(team.workers('lead')!.agent('slow')?.status).toBe('stopped');
});

test('shutdown drains late workspace opens and returns them once without starting a turn', async () => {
	const opening =
		Promise.withResolvers<
			Awaited<ReturnType<NonNullable<Host['open_workspace']>>>
		>();
	const close = vi.fn(async () => ({
		branch: 'topic',
		commits: 0,
		kept: false,
		diffstat: '',
	}));
	const team = setup_team(
		async () => 'ready',
		1,
		() => opening.promise,
	);
	const lead = team.spawn({ name: 'lead', task: 'lead' });
	await team.wait(undefined, 1000, signal);
	const child = team.workers('lead')!;
	const start = child.open({
		name: 'worker',
		workspace: 'worktree',
		task: 'work',
	});
	team.stop('lead');
	opening.resolve({ branch: 'topic', close });
	await expect(start).rejects.toThrow();
	await lead.closed;
	expect(close).toHaveBeenCalledOnce();
	expect(child.agents).toHaveLength(0);
});

test('an older host can ignore the binding and keep flat agent tools', async () => {
	const host = scripted_host(
		async (_agent, tools) => tools.map((t) => t.name).join(','),
		1,
	);
	const create = host.create;
	host.create = (spec, tools, place) => create(spec, tools, place);
	const team = new Team(host, support);
	onTestFinished(() => team.dispose());
	team.spawn({ name: 'solo', task: 'one job' });
	const [result] = await team.wait(undefined, 1000, signal);
	expect(result.text).toBe('post,agent_read');
});

async function branch_team(
	diffstat = '',
	saved?: Record<string, string>,
) {
	const { provider, select, session, ui } =
		registered_provider(saved);
	const branch = 'agents/docs';
	const host = scripted_host(
		async () => 'ready',
		1,
		async () => ({
			branch,
			close: async () => ({
				branch,
				kept: true,
				commits: 1,
				diffstat,
			}),
		}),
	);
	const publish = vi.fn<BranchPort['publish']>();
	const merge = vi.fn<BranchPort['merge']>();
	publish.mockResolvedValue({ ok: false, reason: 'No remote' });
	merge.mockResolvedValue({ ok: true, text: 'Merged' });
	host.branches = { publish, merge };
	const notice = Promise.withResolvers<string>();
	function record(mail: Mail) {
		if (mail.from === support.system) notice.resolve(mail.text);
	}
	host.coordinator.deliver = record;
	host.mail_history = { load: () => [], save: record };
	const team = provider.create(host);
	onTestFinished(() => team.dispose());
	const agent = await team.open({
		name: 'docs',
		task: 'write',
		workspace: 'worktree',
	});
	return {
		agent,
		host,
		publish,
		merge,
		select,
		session,
		ui,
		finish() {
			team.finish(agent.name);
			return notice.promise;
		},
	};
}

test('Keep the branch at hand-back skips publishing and asking', async () => {
	const { host, publish, select, merge, finish } =
		await branch_team();
	host.branch_prompt = () => false;
	expect(await finish()).toContain('agents/docs');
	expect(publish).not.toHaveBeenCalled();
	expect(select).not.toHaveBeenCalled();
	expect(merge).not.toHaveBeenCalled();
});

test('a saved Keep the branch overrides the host at hand-back', async () => {
	const { host, publish, select, finish } = await branch_team('', {
		branch_prompt: 'off',
	});
	host.branch_prompt = () => true;
	expect(await finish()).toContain('agents/docs');
	expect(publish).not.toHaveBeenCalled();
	expect(select).not.toHaveBeenCalled();
});

test('a successful pull request skips the merge question', async () => {
	const { publish, select, merge, finish } = await branch_team();
	publish.mockResolvedValue({ ok: true, text: 'PR URL' });
	expect(await finish()).toContain('PR URL');
	expect(select).not.toHaveBeenCalled();
	expect(merge).not.toHaveBeenCalled();
});

test('Merge after a failed PR includes a multiline diff and keeps the totals', async () => {
	const files = Array.from(
		{ length: 15 },
		(_, i) => ` src/long/path/to/edited/file-number-${i}.ts | 3 ++-`,
	);
	const { agent, select, merge, finish } = await branch_team(
		[...files, ' 15 files changed'].join('\n'),
	);
	select.mockResolvedValue('Merge');
	expect(await finish()).toContain('Merged');
	expect(select).toHaveBeenCalledExactlyOnceWith(
		[
			"Merge agents/docs (1 commit by agent docs) into the checkout's current branch?",
			'Not now keeps the branch without merging.',
			...files.slice(0, 12).map((file) => file.trim()),
			'… 3 more files',
			'15 files changed',
		].join('\n'),
		['Merge', 'Not now'],
	);
	expect(merge).toHaveBeenCalledExactlyOnceWith(agent.result);
});

test.each(['Not now', undefined])(
	'answer %s keeps the branch',
	async (answer) => {
		const { select, merge, finish } = await branch_team();
		select.mockResolvedValue(answer);
		expect(await finish()).toContain('kept without merging');
		expect(select).toHaveBeenCalledOnce();
		expect(merge).not.toHaveBeenCalled();
	},
);

test('a background session never shows its diff in the active session', async () => {
	const { host, ui, merge, finish } = await branch_team();
	host.current = () => false;
	expect(await finish()).toContain('kept without merging');
	expect(ui).not.toHaveBeenCalled();
	expect(merge).not.toHaveBeenCalled();
});

test('switching sessions cancels the prompt and ignores a late Merge', async () => {
	const { ui, session, select, merge, finish } = await branch_team();
	select.mockImplementation(async () => {
		session.abort();
		return 'Merge';
	});
	expect(await finish()).toContain('kept without merging');
	expect(ui.mock.calls[0][0].aborted).toBe(true);
	expect(merge).not.toHaveBeenCalled();
});

test('branch operations drain before the parent workspace closes', async () => {
	const publish = Promise.withResolvers<{ ok: true; text: string }>();
	const host = scripted_host(async () => '', 1);
	const worker = host.create({ name: 'check', task: 'task' }, []);
	const desk = new BranchDesk(
		{ publish: () => publish.promise, merge: vi.fn() },
		vi.fn(),
		() => true,
	);
	const arrived = desk.arrived({
		...worker,
		prompt_branch: true,
		result: {
			kept: true,
			branch: 'branch',
			commits: 1,
			diffstat: '',
		},
	});
	const closed = vi.fn();
	const drain = desk.drain().then(closed);
	await new Promise<void>((resolve) => queueMicrotask(resolve));
	expect(closed).not.toHaveBeenCalled();
	publish.resolve({ ok: true, text: 'Published' });
	await Promise.all([drain, arrived]);
	expect(closed).toHaveBeenCalledOnce();
	worker.dispose();
});
