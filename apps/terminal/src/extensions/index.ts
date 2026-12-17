import { commands_with } from '@svarness/app/commands/commands';
import {
	agent_commands,
	command_info,
	mcp_commands,
	room_commands,
	sandbox_commands,
	talk_commands,
	user_commands,
	workflow_commands,
} from '@svarness/app/extensions/commands';
import { shipped_packages } from '@svarness/app/extensions/package-store';
import { room_host_port } from '@svarness/app/extensions/room-host';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import {
	create_workflow,
	workflow_registration,
} from '@svarness/app/extensions/workflow';
import type { AppServices } from '@svarness/app/services';
import { open_url } from '@svarness/app/system';
import { ask_registration, Questions } from '@svarness/ask-user';
import {
	create_collaboration,
	type RoomStore,
} from '@svarness/collaboration';
import type { ChangeReporter } from '@svarness/core';
import type {
	ExtensionApi,
	ExtensionKeyEvent,
} from '@svarness/domain/extension-api';
import * as evals from '@svarness/eval/command';
import {
	mcp_auth_path,
	mcp_registration,
	McpSession,
	McpSlot,
} from '@svarness/mcp';
import { with_ended } from '@svarness/presentation';
import {
	sandbox_registration,
	SandboxSetup,
} from '@svarness/sandbox';
import {
	register_talk,
	talk_registration,
	type Talk,
} from '@svarness/talk';
import { basename, dirname, join } from 'node:path';
import { untrack } from 'svelte';
import { agents_registration, TeamSlot } from './agents/index.ts';
import { mount_questions } from './ask-user/index.ts';
import type { ExtensionHost } from './extension.ts';
import { UserSlot } from './user/index.ts';

export type { ExtensionPanel } from './extension.ts';

function bundled(
	id: string,
	label: string,
	hint: string,
	commands: readonly ExtensionCommand[] = [],
) {
	return { id, label, hint, commands };
}

export const agents = bundled(
	'agents',
	'Agents',
	'Run background agents and exchange messages between sessions.',
	agent_commands,
);

export const ask_user = bundled(
	'ask-user',
	'Questions from the model',
	'Let the model ask you a question during a reply.',
);

export const collaboration = bundled(
	'collaboration',
	'Collaboration',
	'Use /room to address selected agents and live sessions. Requires Agents.',
	room_commands,
);

export const mcp = bundled(
	'mcp',
	'MCP',
	'Connect configured servers and offer their tools to the model.',
	mcp_commands,
);

export const sandbox = bundled(
	'sandbox',
	'Sandboxes',
	'Manage remote workspaces for agents. Turning this off does not stop running sandboxes.',
	sandbox_commands,
);

export const talk = bundled(
	'talk',
	'Talk',
	'Voice input and the hold-Space shortcut. Configure dictation with /talk setup.',
	talk_commands,
);

export const workflow = bundled(
	'workflow',
	'Workflows',
	'Compare models, save eval cases and replay turns.',
	workflow_commands,
);

export const user = bundled(
	'user',
	'Extensions',
	'Manage extension files.',
	user_commands,
);

function shipped_bundles() {
	const here = import.meta.dirname;
	const source = basename(here) === 'extensions';

	const folder = join(
		here,
		source ? '../../../../extensions' : 'extensions',
	);

	return shipped_packages(folder).map((pkg) => ({
		...bundled(pkg.id, pkg.label, pkg.hint),
		files: (source ? [pkg.source] : pkg.extensions).map((entry) =>
			join(pkg.root, entry),
		),
	}));
}

const shipped_extensions = shipped_bundles();

export const extensions = [
	agents,
	ask_user,
	collaboration,
	...shipped_extensions,
	mcp,
	sandbox,
	talk,
	workflow,
	user,
];

type Bundle = ReturnType<typeof bundled>;

type Services = {
	mcp?: McpSlot;
	sandbox?: SandboxSetup;
	talk?: Talk;
};

export type ExtensionRuntime = {
	user: UserSlot;
	questions: Questions;
	team?: TeamSlot;
	rooms?: ReturnType<typeof create_collaboration>;
	mcp?: McpSlot;
	sandbox?: SandboxSetup;
	workflows?: ReturnType<typeof create_workflow>;
};

function mcp_slot({ auth_path, cwd }: LiveContext) {
	return new McpSlot(
		new McpSession({
			cwd,
			files: {
				user: join(dirname(auth_path), 'mcp.json'),
				project: join(cwd, '.svarness', 'mcp.json'),
			},
			oauth_path: mcp_auth_path(auth_path),
		}),
		open_url,
	);
}

function selected_bundles(
	list: readonly Bundle[],
	live?: LiveContext,
) {
	return new Set(
		list.filter((bundle) => {
			if (bundle === user) return true;
			const { id, label, hint } = bundle;
			const active = live?.extensions?.add(id, label, hint);

			return bundle === ask_user || active !== false;
		}),
	);
}

function bundle_registrar(slot: UserSlot, pending: Promise<void>[]) {
	return function register(
		bundle: Bundle,
		setup: (api: ExtensionApi) => void | Promise<void>,
	) {
		pending.push(
			slot.found
				.register(setup, bundle.id, bundle.commands)
				.catch((error) => {
					slot.found.failed.push({
						file: bundle.id,
						error: String(error),
					});
				}),
		);
	};
}

function start(
	live: LiveContext | undefined,
	list: readonly Bundle[],
	services: Services,
): ExtensionRuntime {
	const questions = live?.questions ?? new Questions();

	const options = live ?? { cwd: '', auth_path: '' };
	const slot = new UserSlot({ ...options, questions });

	const runtime: ExtensionRuntime = { user: slot, questions };
	const pending: Promise<void>[] = [];

	const active = selected_bundles(list, live);
	const enabled = (bundle: Bundle) => active.has(bundle);

	const register = bundle_registrar(slot, pending);

	if (enabled(agents)) {
		if (live) runtime.team = new TeamSlot();
		register(agents, agents_registration(runtime.team));
	}

	if (enabled(ask_user) && live)
		register(
			ask_user,
			ask_registration(
				live.ask_user ??
					(() => live.extensions?.active(ask_user.id) ?? true),
			),
		);

	if (enabled(collaboration)) {
		const rooms = create_collaboration(room_commands[0].label);

		if (runtime.team) runtime.rooms = rooms;
		register(collaboration, rooms.register);
	}

	if (enabled(mcp)) {
		if (live) runtime.mcp = services.mcp ?? mcp_slot(live);
		register(mcp, mcp_registration(runtime.mcp));
	}

	if (enabled(sandbox)) {
		if (live) {
			const setup = services.sandbox ?? new SandboxSetup(live);
			runtime.sandbox = setup;
			slot.found.add_providers = (entries) =>
				setup.add_providers(entries);
		}

		register(sandbox, sandbox_registration(runtime.sandbox));
	}

	if (enabled(talk))
		register(
			talk,
			live && !services.talk
				? register_talk
				: talk_registration(services.talk),
		);

	if (enabled(workflow)) {
		if (live) runtime.workflows = create_workflow(evals, live);
		register(
			workflow,
			workflow_registration(runtime.workflows, () =>
				slot.host?.conversation?.(),
			),
		);
	}

	if (enabled(user))
		register(user, (api) =>
			api.register_command({
				...command_info(user_commands[0]),
				run: () => slot.describe(),
			}),
		);

	slot.ready = Promise.all(pending).then(() => {});

	if (live) {
		for (const bundle of shipped_extensions)
			if (enabled(bundle)) slot.load_shipped(bundle.id, bundle.files);

		if (list.includes(user)) slot.load(live.trust);
	}

	return runtime;
}

export const start_extensions = (
	live: LiveContext,
	list: readonly Bundle[] = extensions,
	services: Services = {},
) => start(live, list, services);

export const offline_extensions = (
	list: readonly Bundle[] = extensions,
) => start(undefined, list, {});

export const user_slot = (runtime: ExtensionRuntime) => runtime.user;

export const team_of = (runtime: ExtensionRuntime) =>
	runtime.team?.team;

export const connect_peers = (
	runtime: ExtensionRuntime,
	...args: Parameters<TeamSlot['connect']>
) => runtime.team?.connect(...args);

export function connect_rooms(
	{ rooms, user }: ExtensionRuntime,
	services: AppServices,
	open?: () => RoomStore,
) {
	if (rooms && user.command_host && open) {
		const { command_host, found } = user;
		rooms.bind(
			room_host_port(open(), command_host, services, (message) =>
				found.notify(message),
			),
		);
	}
}

export const sandbox_setup_of = (runtime: ExtensionRuntime) =>
	runtime.sandbox;

export function bind_team(
	runtime: ExtensionRuntime,
	...args: Parameters<TeamSlot['bind']>
) {
	runtime.team?.bind(...args);
}

export const agents_port = (
	current: () => ExtensionRuntime,
	services?: Pick<AppServices, 'ended_agents'>,
) => {
	const team = team_of(untrack(current));

	return services?.ended_agents
		? with_ended(team, () => services.ended_agents?.() ?? [])
		: team;
};

export const extension_tools = (runtime: ExtensionRuntime) =>
	runtime.user.found.tools;

export const extension_report =
	(runtime: ExtensionRuntime): ChangeReporter =>
	(files, signal) =>
		runtime.user.report(files, signal);

export const extension_ports = (runtime: ExtensionRuntime) => ({
	extra_tools: () => extension_tools(runtime),
	report: extension_report(runtime),
	hooks: () => runtime.user.hooks,
});

export const session_commands = (runtime: ExtensionRuntime) =>
	commands_with(runtime.user.commands);

export class MountedExtensions {
	readonly #runtime: ExtensionRuntime;
	readonly #questions: ReturnType<typeof mount_questions>;

	constructor(runtime: ExtensionRuntime, host: ExtensionHost) {
		this.#runtime = runtime;
		this.#questions = mount_questions(host, runtime.questions);
		const slot = runtime.user;
		slot.host = host;
		slot.notify = host.report;
		void slot.ready.then(() => {
			if (slot.found.signal.aborted) return;
			slot.found.ready((source) =>
				slot.context(slot.found.signal, source),
			);
			const count = slot.found.failed.length;

			if (count)
				slot.found.notify(
					`${count} extension${count === 1 ? '' : 's'} failed to load. /extensions shows why.`,
				);
		});
	}

	get commands() {
		return session_commands(this.#runtime);
	}

	run(name: string, args: string) {
		const slot = this.#runtime.user;

		return slot.found.command(name)
			? slot.run(name, args)
			: undefined;
	}

	key(event: ExtensionKeyEvent) {
		const slot = this.#runtime.user;

		return slot.found.key(event, (source) =>
			slot.context(undefined, source),
		);
	}

	blur() {
		this.#runtime.user.found.blur();
	}

	get title() {
		return (
			this.#questions.title() ||
			this.#runtime.user.status.values().next().value ||
			''
		);
	}

	get waiting() {
		return this.#questions.waiting();
	}

	dispose() {
		const slot = this.#runtime.user;
		slot.found.dispose();
		slot.host = undefined;
		slot.status.clear();
		this.#questions.dispose();
	}
}
