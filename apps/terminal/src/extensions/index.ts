import { commands_with } from '@svarness/app/commands/commands';
import { workflow_commands } from '@svarness/app/extensions/commands';
import type {
	ExtensionRun,
	LiveContext,
} from '@svarness/app/extensions/types';
import { workflow_extension } from '@svarness/app/extensions/workflow';
import type { AppServices } from '@svarness/app/services';
import type { ChangeReporter } from '@svarness/core';
import type { ExtraTool } from '@svarness/domain';
import type { ExtensionKeyEvent } from '@svarness/domain/extension-api';
import * as evals from '@svarness/eval/command';
import { register_lsp } from '@svarness/lsp';
import { with_ended } from '@svarness/presentation';
import { untrack } from 'svelte';
import { agents, type TeamSlot } from './agents/index.ts';
import { ask_user } from './ask-user/index.ts';
import type {
	Extension,
	ExtensionHost,
	ExtensionPanel,
	MountedExtension,
} from './extension.ts';
import { mcp } from './mcp/index.ts';
import { sandbox } from './sandbox/index.ts';
import { talk } from './talk/index.ts';
import { user, UserSlot } from './user/index.ts';

export const workflow = {
	...workflow_extension(evals),
	switch: {
		label: 'Workflows',
		hint: 'Compare models, save eval cases and replay turns.',
	},
	commands: workflow_commands,
};

export const lsp: Extension = {
	id: 'lsp',
	switch: {
		label: 'Language servers',
		hint: 'Offer code navigation tools and check changed files for diagnostics.',
	},
	commands: [],
	setup: register_lsp,
	mount: () => ({}),
};

export const extensions: readonly Extension[] = [
	agents,
	ask_user,
	lsp,
	mcp,
	sandbox,
	talk,
	workflow,
	user,
];

export type { ExtensionPanel } from './extension.ts';

export type ExtensionSlot<State = unknown> = {
	extension: Extension<State>;
	state: State | undefined;
};

// Look up the state by the definition that created it, not by its class.
export function extension_state<State>(
	slots: readonly ExtensionSlot[],
	definition: Extension<State>,
) {
	return slots.find(
		(slot): slot is ExtensionSlot<State> =>
			slot.extension === definition,
	)?.state;
}

export function start_extensions(
	live: LiveContext,
	list: readonly Extension[] = extensions,
): ExtensionSlot[] {
	const active = list.filter(
		({ id, switch: option }) =>
			!option ||
			!live.extensions ||
			live.extensions.add(id, option.label, option.hint),
	);

	const slots: ExtensionSlot[] = active.map((extension) => ({
		extension,
		state: extension.start?.(live),
	}));

	// Share one registry, even when a test starts just a bundled module.
	let registry = extension_state(slots, user);

	for (const { extension, state } of slots) {
		if (!extension.setup) continue;
		const { id } = extension;

		if (!registry) {
			registry = new UserSlot(live);
			slots.push({ extension: user, state: registry });
		}

		const { found } = registry;

		const registered = found
			.register((api) => extension.setup!(api, state), id)
			.catch((error) => {
				found.failed.push({ file: id, error: String(error) });
			});

		registry.ready = Promise.all([registered, registry.ready]).then(
			() => {},
		);
	}

	const setup = extension_state(slots, sandbox);

	if (setup && registry) {
		registry.found.add_providers = (entries) =>
			setup.add_providers(entries);
		setup.ready = registry.ready;
	}

	return check_tool_names(slots);
}

export const user_slot = (slots: readonly ExtensionSlot[]) =>
	extension_state(slots, user);

export const team_slot = (slots: readonly ExtensionSlot[]) =>
	extension_state(slots, agents);

export const team_of = (slots: readonly ExtensionSlot[]) =>
	team_slot(slots)?.team;

export const connect_peers = (
	slots: readonly ExtensionSlot[],
	workspace: string,
	services: AppServices,
) => extension_state(slots, agents)?.connect(workspace, services);

export const agents_port = (
	slots: () => readonly ExtensionSlot[],
	services?: Pick<AppServices, 'ended_agents'>,
) => {
	const team = team_of(untrack(slots));

	return services?.ended_agents
		? with_ended(team, () => services.ended_agents?.() ?? [])
		: team;
};

export const sandbox_setup_of = (slots: readonly ExtensionSlot[]) =>
	extension_state(slots, sandbox);

export const user_extensions_of = (slots: readonly ExtensionSlot[]) =>
	extension_state(slots, user)?.info();

export const mcp_servers_of = (slots: readonly ExtensionSlot[]) =>
	extension_state(slots, mcp)?.servers;

export function bind_team(
	slots: readonly ExtensionSlot[],
	...args: Parameters<TeamSlot['bind']>
) {
	extension_state(slots, agents)?.bind(...args);
}

export const extension_tools = (
	slots: readonly ExtensionSlot[],
): ExtraTool[] => slots.flatMap(slot_tools);

export const extension_report =
	(slots: readonly ExtensionSlot[]): ChangeReporter =>
	async (files, signal) => {
		const texts: string[] = [];

		for (const { extension, state } of slots) {
			if (state === undefined || !extension.report) continue;
			const text = await extension.report(state)(files, signal);

			if (text) texts.push(text);
		}

		return texts.join('\n\n') || undefined;
	};

export const extension_ports = (slots: readonly ExtensionSlot[]) => ({
	extra_tools: () => extension_tools(slots),
	report: extension_report(slots),
	hooks: () => extension_state(slots, user)?.hooks,
});

const slot_tools = ({ extension, state }: ExtensionSlot) =>
	extension.tools?.(state) ?? [];

function check_tool_names(slots: ExtensionSlot[]) {
	const owners = new Map<string, string>();

	for (const slot of slots)
		for (const { name } of slot_tools(slot)) {
			const other = owners.get(name);

			if (other !== undefined)
				throw new Error(
					`Extensions "${other}" and "${slot.extension.id}" both offer a tool named ${name}.`,
				);
			owners.set(name, slot.extension.id);
		}

	const registry = extension_state(slots, user);

	if (registry) {
		const others = slots.filter((slot) => slot.extension !== user);
		registry.found.extension_owns = (name) =>
			others.some(
				(slot) =>
					slot.extension.owns_tool?.(name) ||
					slot_tools(slot).some((tool) => tool.name === name),
			);
	}

	return slots;
}

export const offline_extensions = (
	list: readonly Extension[] = extensions,
): ExtensionSlot[] =>
	check_tool_names(
		list.map((extension) => ({ extension, state: undefined })),
	);

const slot_commands = ({ extension, state }: ExtensionSlot) => [
	...extension.commands,
	...(extension.additional_commands?.(state) ?? []),
];

// One live list for the picker, /help, typed commands and the model.
export const session_commands = (slots: readonly ExtensionSlot[]) =>
	commands_with(slots.flatMap(slot_commands));

async function opened(
	part: MountedExtension,
	name: string,
	args: string,
): Promise<RunResult> {
	const result = await part.run!(name, args);

	if (result.kind !== 'panel') return result;
	const panel = part.panel?.(result.panel);

	if (!panel)
		throw new Error(`/${name} has no panel ${result.panel}.`);

	return { kind: 'open', panel };
}

export type RunResult = ExtensionRun<ExtensionPanel>;

// Mount once per app, but read contributions at use time: project trust and
// asynchronous setup can change the list without remounting the terminal.
export class MountedExtensions {
	readonly #slots: readonly ExtensionSlot[];
	readonly #parts: MountedExtension[];
	readonly #held = new Map<string, MountedExtension>();

	constructor(slots: readonly ExtensionSlot[], host: ExtensionHost) {
		this.#slots = slots;
		this.#parts = slots.map(({ extension, state }) =>
			extension.mount(host, state),
		);
	}

	get commands() {
		return session_commands(this.#slots);
	}

	run(name: string, args: string): Promise<RunResult> | undefined {
		const owner = this.#parts.find(
			(part, i) =>
				part.run &&
				slot_commands(this.#slots[i]).some((c) => c.id === name),
		);

		return owner && opened(owner, name, args);
	}

	key(key: ExtensionKeyEvent) {
		// Once a press or repeat was consumed, keep its tail with that owner.
		const owner = this.#held.get(key.name);

		if (key.kind !== 'repeat') this.#held.delete(key.name);

		if (owner && key.kind !== 'press') return !!owner.key?.(key);

		const part = this.#parts.find((candidate) =>
			candidate.key?.(key),
		);

		if (part && key.kind !== 'release')
			this.#held.set(key.name, part);

		return !!part;
	}

	blur() {
		this.#held.clear();

		for (const part of this.#parts) part.blur?.();
	}

	get title() {
		for (const part of this.#parts) {
			const title = part.title?.();

			if (title) return title;
		}

		return '';
	}

	get waiting() {
		return this.#parts.some((part) => part.waiting?.());
	}

	dispose() {
		for (const part of this.#parts) part.dispose?.();
	}
}
