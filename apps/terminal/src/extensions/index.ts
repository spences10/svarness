import { commands_with } from '@svarness/app/commands/commands';
import {
	command_info,
	user_commands,
} from '@svarness/app/extensions/commands';
import { shipped_packages } from '@svarness/app/extensions/package-store';
import { messaging_port } from '@svarness/app/extensions/messaging';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import { create_workflow } from '@svarness/app/extensions/workflow';
import type { SessionStores } from '@svarness/app/session-services.svelte';
import type { AppServices } from '@svarness/app/services';
import { Questions } from '@svarness/ask-user';
import type { ChangeReporter } from '@svarness/core';
import type { ExtensionKeyEvent } from '@svarness/domain/extension-api';
import * as evals from '@svarness/eval/command';
import { with_ended } from '@svarness/presentation';
import { basename, join } from 'node:path';
import { untrack } from 'svelte';
import type { TeamSlot } from '@svarness/app/agent/slot';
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
		live_tools: pkg.live_tools,
		offline: pkg.offline,
		files: (source ? [pkg.source] : pkg.extensions).map((entry) =>
			join(pkg.root, entry),
		),
	}));
}

const shipped_extensions = shipped_bundles();

export const extensions = [...shipped_extensions, user];

type Bundle = ReturnType<typeof bundled> & { live_tools?: boolean };

export type ExtensionRuntime = {
	user: UserSlot;
	questions: Questions;
	team?: TeamSlot;
	workflows?: ReturnType<typeof create_workflow>;
};

function selected_bundles(
	list: readonly Bundle[],
	live?: LiveContext,
) {
	return new Set(
		list.filter((bundle) => {
			if (bundle === user) return true;
			const { id, label, hint, live_tools } = bundle;

			const active = live?.extensions?.add(
				id,
				label,
				hint,
				live_tools,
			);

			return live_tools || active !== false;
		}),
	);
}

function start(
	live: LiveContext | undefined,
	list: readonly Bundle[],
): ExtensionRuntime {
	const questions = live?.questions ?? new Questions();

	const options = live ?? { cwd: '', auth_path: '' };
	const slot = new UserSlot({ ...options, questions });

	const runtime: ExtensionRuntime = {
		user: slot,
		questions,
		get team() {
			return live ? slot.found.team : undefined;
		},
	};

	const active = selected_bundles(list, live);

	if (live)
		slot.found.sandbox_host = {
			session: live.session ?? (() => undefined),
			settings: live.sandbox ?? (() => undefined),
			prompt: live.sandbox_prompt ?? (() => true),
			live: () => runtime.team?.live_sandboxes() ?? new Set(),
		};

	if (live) runtime.workflows = create_workflow(evals, live);
	slot.found.replays = runtime.workflows;

	if (active.has(user))
		slot.ready = slot.found
			.register(
				(api) =>
					api.register_command({
						...command_info(user_commands[0]),
						run: () => slot.describe(),
					}),
				user.id,
				user.commands,
			)
			.catch((error) => {
				slot.found.failed.push({
					file: user.id,
					error: String(error),
				});
			});

	for (const bundle of shipped_extensions)
		if ((live || bundle.offline) && active.has(bundle))
			slot.load_shipped(bundle.id, bundle.files);

	if (live && list.includes(user)) slot.load(live.trust);

	return runtime;
}

export const start_extensions = (
	live: LiveContext,
	list: readonly Bundle[] = extensions,
) => start(live, list);

export const offline_extensions = (
	list: readonly Bundle[] = extensions,
) => start(undefined, list);

export const user_slot = (runtime: ExtensionRuntime) => runtime.user;

export const team_of = (runtime: ExtensionRuntime) =>
	runtime.team?.team;

export const connect_peers = (
	runtime: ExtensionRuntime,
	...args: Parameters<TeamSlot['connect']>
) => {
	let close: (() => void) | undefined;

	const cancel = runtime.user.found.on_team((team) => {
		close = team.connect(...args);
	});

	return () => {
		cancel();
		close?.();
	};
};

export function connect_messaging(
	{ user }: ExtensionRuntime,
	services: AppServices,
	open?: SessionStores['open_channels'],
) {
	const { found } = user;
	user.ready = user.ready
		.then(() => {
			const command = user.command_host;

			if (command?.team && open)
				found.connect_messaging(() =>
					messaging_port(open(), command, services, (text) =>
						found.notify(text),
					),
				);
		})
		.catch((error) => found.notify(String(error)));
}

export function bind_team(
	runtime: ExtensionRuntime,
	...args: Parameters<TeamSlot['bind']>
) {
	runtime.user.found.on_team((team) => team.bind(...args));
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
