import { commands } from '@svarness/app/commands/commands';
import { messaging_port } from '@svarness/app/extensions/messaging';
import type { LiveContext } from '@svarness/app/extensions/types';
import { create_workflow } from '@svarness/app/extensions/workflow';
import type { SessionStores } from '@svarness/app/session-services.svelte';
import type { AppServices } from '@svarness/app/services';
import { Questions } from '@svarness/app/questions';
import type { ChangeReporter } from '@svarness/core';
import type { ExtensionKeyEvent } from '@svarness/domain/harness-api';
import * as evals from '@svarness/eval/command';
import { with_ended } from '@svarness/presentation';
import { untrack } from 'svelte';
import type { TeamSlot } from '@svarness/app/agent/slot';
import { mount_questions } from '../questions/index.ts';
import type { ExtensionHost } from './extension.ts';
import { UserSlot } from './user/index.ts';

export type { ExtensionPanel } from './extension.ts';

export type ExtensionRuntime = {
	user: UserSlot;
	questions: Questions;
	team?: TeamSlot;
};

function start(live?: LiveContext): ExtensionRuntime {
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

	if (live) {
		slot.found.sandbox_host = {
			session: live.session ?? (() => undefined),
			settings: live.sandbox ?? (() => undefined),
			prompt: live.sandbox_prompt ?? (() => true),
			live: () => runtime.team?.live_sandboxes() ?? new Set(),
		};

		slot.found.replays = () => create_workflow(evals, live);
		slot.load(live.trust);
	}

	return runtime;
}

export const start_extensions = (live: LiveContext) => start(live);

export const offline_extensions = () => start();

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
					messaging_port(
						open(),
						command,
						services,
						(text) => found.notify(text),
						found.signal,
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

export const session_commands = (runtime: ExtensionRuntime) => [
	...commands,
	...runtime.user.commands,
];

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

		if (name === 'extensions')
			return slot.ready.then(() => ({
				kind: 'message' as const,
				text: slot.describe(),
			}));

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
