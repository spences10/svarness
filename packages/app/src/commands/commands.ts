import {
	observability_ranges,
	type AgentInfo,
	type PickerOption,
} from '@svarness/domain';
import type { ExtensionSlashCommand } from '@svarness/domain/harness-api';
import { built_in_tool_names } from '@svarness/model';
import type { NoticeContent } from '@svarness/presentation';
import { skill_prefix } from './skill-command.ts';

export const message = (text: NoticeContent) =>
	({ kind: 'message', text }) as const;

export type Choice = PickerOption & {
	changes?: boolean;
	takes_args?: boolean;
};

type ArgumentCompleter = NonNullable<
	ExtensionSlashCommand['get_argument_completions']
>;

export function argument_choices(options: readonly Choice[]) {
	return ((prefix) =>
		options.filter(
			({ id }) => id.startsWith(prefix) && id !== prefix,
		)) satisfies ArgumentCompleter;
}

export function listed_command({
	name,
	description,
	changes,
	takes_args,
}: Omit<ExtensionSlashCommand, 'run'>): Choice {
	return {
		id: name,
		label: `/${name}`,
		description,
		changes,
		takes_args,
	};
}

export const commands: readonly Choice[] = [
	listed_command({
		name: 'help',
		description: 'Browse commands',
	}),
	listed_command({
		name: 'settings',
		description: 'Theme, provider, model, approvals… (F2)',
	}),
	listed_command({
		name: 'theme',
		description: 'Choose a color theme',
	}),
	listed_command({
		name: 'suggest',
		description:
			'Next-prompt suggestion: on, off, or empty to show it',
	}),
	listed_command({
		name: 'tools',
		description: 'Show workspace tools and limits',
	}),
	listed_command({
		name: 'history',
		description:
			'Resume a workspace session or read an agent transcript',
		changes: true,
	}),
	listed_command({
		name: 'resume',
		description: 'Same as /history',
		changes: true,
	}),
	listed_command({
		name: 'new',
		description: 'Start a fresh workspace session',
		changes: true,
	}),
	listed_command({
		name: 'fork',
		description:
			'Copy this chat and switch to it. Optional: /fork name',
		changes: true,
	}),
	listed_command({
		name: 'session',
		description: 'Show this session’s ID, name and workspace',
	}),
	listed_command({
		name: 'name',
		takes_args: true,
		description: 'Name this session; empty shows the current name',
	}),
	listed_command({
		name: 'reload',
		description:
			'Build the app again in place, reopening this session',
		changes: true,
	}),
	listed_command({
		name: 'undo',
		description: "Revert the last turn's file changes (^Z)",
		changes: true,
	}),
	listed_command({
		name: 'rewind',
		description: 'Go back to an earlier turn, or branch (Esc Esc)',
		changes: true,
	}),
	listed_command({
		name: 'compact',
		description:
			'Summarise older turns to free context; text after it is the focus',
		changes: true,
	}),
	listed_command({
		name: 'usage',
		description: 'Show model and tool usage',
	}),
	listed_command({
		name: 'observability',
		description: `Open the dashboard in your browser · tui for terminal trace · ${observability_ranges.join(', ')} for reports`,
	}),
	listed_command({
		name: 'storage',
		description:
			'Show the database file, its size and row counts; compact shrinks it',
	}),
	listed_command({
		name: 'skills',
		description:
			'Browse reusable workflows and see which skills loaded',
	}),
	listed_command({
		name: 'context',
		description:
			'Show what fills the context, and its AGENTS.md files',
	}),
	listed_command({
		name: 'trust',
		description: 'Decide whether to load this folder’s extensions',
	}),
	listed_command({
		name: 'watch',
		takes_args: true,
		description: 'Pin a live widget; Tab lists the sources',
	}),
	listed_command({
		name: 'widgets',
		description: 'List live widgets',
	}),
	listed_command({
		name: 'pin',
		takes_args: true,
		description: 'Move a live widget from a reply to the pinned area',
	}),
	listed_command({
		name: 'unwatch',
		takes_args: true,
		description: 'Stop and unpin a widget by id (^X: the newest pin)',
	}),
	listed_command({
		name: 'model',
		description:
			'Choose a session model; /model default saves it for new sessions',
	}),
	listed_command({
		name: 'login',
		description: 'Add an API key or sign in to a provider',
		changes: true,
	}),
	listed_command({
		name: 'logout',
		description: 'Remove stored provider credentials',
		changes: true,
	}),
	listed_command({
		name: 'extensions',
		description: 'Show extension switches, loaded files and failures',
	}),
];

const skill_options = { changes: true, takes_args: true };

export function command_of(
	text: string,
	list: readonly Choice[] = commands,
) {
	const [, id, args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;

	if (id.startsWith(skill_prefix))
		return {
			id,
			args,
			skill: id.slice(skill_prefix.length),
			...skill_options,
		};

	const command = list.find((c) => c.id === id);

	return {
		id,
		args,
		changes: command?.changes,
		enabled: !id || !!command,
	};
}

export function commands_now(
	idle: boolean,
	list = commands,
	skills?: AgentInfo['skills'],
) {
	const entries = skills?.map(({ name, description }) =>
		listed_command({
			name: skill_prefix + name,
			description,
			...skill_options,
		}),
	);

	const options = entries?.length ? [...list, ...entries] : list;

	return idle
		? options
		: options.map((c) =>
				c.changes
					? {
							...c,
							description: c.description + ' · after the reply',
						}
					: c,
			);
}

export const tools_help = [
	`Tools the model can call: ${built_in_tool_names.join(', ')}. Extensions can add more.`,
	'read · Read a file, optionally by line range.',
	'list · List directory entries.',
	'codemode · Run JavaScript with the file, shell and extension tools available to scripts.',
	'edit_file / write_file / run_command · Change files or run shell commands. Each change is written and each command runs at once; /undo reverts the file changes of the last turn.',
].join('\n');

export const capabilities_summary = (
	list: readonly Choice[] = commands,
) =>
	'You run inside svarness, a terminal coding harness. ' +
	'The user can type slash commands (' +
	list
		.flatMap((c) => (c.id.startsWith(skill_prefix) ? [] : [c.label]))
		.join(' ') +
	`), /${skill_prefix}name [request] to invoke a skill, @ to search workspace files and folders (Ctrl+G previews, Enter inserts a path only), drag in image paths, and press F2 for settings. ` +
	'In the composer ! and !! run immediately, even during a reply. ! shares output on the next turn; !! keeps it local. ' +
	'You can suggest them when they fit, for example /watch to pin something live or /observability to open the dashboard.';
