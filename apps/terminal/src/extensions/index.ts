import { workflow_tool } from '@svarness/app/commands/eval-advice';
import { SandboxSetup } from '@svarness/sandbox';
import type {
	ExtensionCommand,
	ExtensionKey,
	ExtensionRun,
	LiveContext,
} from '@svarness/app/extensions/types';
import type { AppServices } from '@svarness/app/services';
import type { ChangeReporter } from '@svarness/core';
import type { ExtraTool } from '@svarness/domain';
import { with_ended } from '@svarness/presentation';
import { untrack } from 'svelte';
import { agents, TeamSlot } from './agents/index.ts';
import { ask_user } from './ask-user/index.ts';
import type {
	Extension,
	ExtensionHost,
	ExtensionPanel,
	MountedExtension,
} from './extension.ts';
import { lsp } from './lsp/index.ts';
import { McpSlot } from '@svarness/mcp';
import { mcp } from './mcp/index.ts';
import { sandbox } from './sandbox/index.ts';
import { talk } from './talk/index.ts';
import { user, UserSlot } from './user/index.ts';

const workflow: Extension<ExtraTool[]> = {
	id: 'workflow',
	commands: [],
	start: ({ advice, experiment }) => [
		...(advice ? [workflow_tool(advice)] : []),
		...(experiment ? [experiment] : []),
	],
	tools: (tools) => tools ?? [],
	mount: () => ({}),
};

// Every extension the terminal app has. Adding one is a folder under
// extensions/ and a line here; the app and commands.ts read only this file.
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

// An extension with what its start gave it, ready for the app to mount.
export type ExtensionSlot = {
	extension: Extension;
	state: unknown;
};

// The extensions of a live session.
export const start_extensions = (
	live: LiveContext,
	list: readonly Extension[] = extensions,
): ExtensionSlot[] =>
	check_tool_names(
		list.map((extension) => ({
			extension,
			state: extension.start?.(live),
		})),
	);

// The team of the agents extension, once it is bound.
const team_slot = (slots: readonly ExtensionSlot[]) =>
	slots
		.map(({ state }) => state)
		.find((state) => state instanceof TeamSlot);

export const team_of = (slots: readonly ExtensionSlot[]) =>
	team_slot(slots)?.team;

export const connect_peers = (
	slots: readonly ExtensionSlot[],
	workspace: string,
	services: AppServices,
) => team_slot(slots)?.connect(workspace, services);

// The agents the panel lists: the team's, and after them the agents a
// resumed session left, ended and read-only.
export const agents_port = (
	slots: () => readonly ExtensionSlot[],
	services?: Pick<AppServices, 'ended_agents'>,
) => {
	const team = team_of(untrack(slots));

	return services?.ended_agents
		? with_ended(team, () => services.ended_agents?.() ?? [])
		: team;
};

// The sandbox extension's keys, settings and agent sandboxes.
export const sandbox_setup_of = (slots: readonly ExtensionSlot[]) =>
	slots
		.map(({ state }) => state)
		.find((state) => state instanceof SandboxSetup);

// What the model is told of the user's own extensions.
export const user_extensions_of = (slots: readonly ExtensionSlot[]) =>
	slots
		.map(({ state }) => state)
		.find((state) => state instanceof UserSlot)
		?.info();

// The MCP servers the settings panel (F2) lists and turns on and off.
export const mcp_servers_of = (slots: readonly ExtensionSlot[]) =>
	slots
		.map(({ state }) => state)
		.find((state) => state instanceof McpSlot)?.servers;

// Gives the agents extension its team, once the coordinator's
// conversation exists. Not called in the offline demo.
export function bind_team(
	slots: readonly ExtensionSlot[],
	...args: Parameters<TeamSlot['bind']>
) {
	for (const { state } of slots)
		if (state instanceof TeamSlot) state.bind(...args);
}

// The tools the extensions offer the model, for each turn.
export const extension_tools = (
	slots: readonly ExtensionSlot[],
): ExtraTool[] => slots.flatMap(slot_tools);

// What the extensions report about the files a turn changed, in order.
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

// What the conversation takes from the extensions: their tools for each
// turn, the report after a turn that changed files, and what the user's
// own extensions do around every tool call.
export const extension_ports = (slots: readonly ExtensionSlot[]) => ({
	extra_tools: () => extension_tools(slots),
	report: extension_report(slots),
	hooks: () =>
		slots
			.map(({ state }) => state)
			.find((state) => state instanceof UserSlot)?.hooks,
});

const slot_tools = ({ extension, state }: ExtensionSlot) =>
	extension.tools?.(state) ?? [];

// Fails at startup when two extensions offer a tool of one name.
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

	for (const { state } of slots) {
		if (!(state instanceof UserSlot)) continue;
		const others = slots.filter((slot) => slot.state !== state);

		state.found.extension_owns = (name) =>
			others.some(
				(slot) =>
					slot.extension.owns_tool?.(name) ||
					slot_tools(slot).some((tool) => tool.name === name),
			);
	}

	return slots;
}

// The extensions of the offline demo and tests: nothing started.
export const offline_extensions = (
	list: readonly Extension[] = extensions,
): ExtensionSlot[] =>
	check_tool_names(
		list.map((extension) => ({ extension, state: undefined })),
	);

// Runs a command and makes the panel it asks for, from the same extension.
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

// An extension command's result, with a panel it opens already made.
export type RunResult = ExtensionRun<ExtensionPanel>;

// The extensions inside one running app. Made while the app component
// starts, so extensions can use Svelte lifecycle hooks.
export class MountedExtensions {
	readonly #parts: {
		commands: readonly ExtensionCommand[];
		part: MountedExtension;
	}[];

	constructor(slots: readonly ExtensionSlot[], host: ExtensionHost) {
		this.#parts = slots.map(({ extension, state }) => ({
			commands: extension.commands,
			part: extension.mount(host, state),
		}));
	}

	// The result of an extension's command, or undefined when no extension has it.
	run(name: string, args: string): Promise<RunResult> | undefined {
		const owner = this.#parts.find((p) =>
			p.commands.some((c) => c.id === name),
		);

		return owner?.part.run && opened(owner.part, name, args);
	}

	// True when an extension used the key.
	key(key: ExtensionKey) {
		return this.#parts.some(({ part }) => part.key?.(key));
	}

	// The first busy extension's composer title.
	get title() {
		for (const { part } of this.#parts) {
			const title = part.title?.();

			if (title) return title;
		}

		return '';
	}

	// True while an extension waits for the user.
	get waiting() {
		return this.#parts.some(({ part }) => part.waiting?.());
	}

	dispose() {
		for (const { part } of this.#parts) part.dispose?.();
	}
}
