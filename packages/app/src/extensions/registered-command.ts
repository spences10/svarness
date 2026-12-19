import type { ExtensionSlashCommand } from '@svarness/domain/harness-api';
import type { AgentRow } from '@svarness/presentation';
import * as v from 'valibot';
import { commands, listed_command } from '../commands/commands.ts';

const optional_text = v.optional(v.string());

const report_row = v.object({
	label: v.string(),
	value: v.optional(v.union([v.string(), v.number()])),
	tone: v.optional(
		v.picklist(['success', 'warning', 'danger', 'muted']),
	),
	detail: optional_text,
	share: v.optional(v.number()),
});

const command_report = v.object({
	title: v.string(),
	summary: optional_text,
	sections: v.array(
		v.object({
			title: optional_text,
			text: optional_text,
			rows: v.optional(v.array(report_row)),
			collapsed: v.optional(v.boolean()),
		}),
	),
	actions: v.optional(
		v.array(
			v.object({ command: v.string(), description: v.string() }),
		),
	),
});

const output_schema = v.union([v.string(), command_report]);

export function command_output(
	value: Awaited<ReturnType<ExtensionSlashCommand['run']>>,
) {
	const parsed = v.safeParse(output_schema, value);

	if (parsed.success) return parsed.output;
}

const command_spec = v.object({
	name: v.pipe(v.string(), v.regex(/^[\p{L}\p{N}_-]+$/u)),
	description: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	takes_args: v.optional(v.boolean()),
	changes: v.optional(v.boolean()),
	capture: v.optional(
		v.object({
			action: v.pipe(v.string(), v.regex(/^\S+$/)),
			parse: v.function(),
		}),
	),
	get_argument_completions: v.optional(v.function()),
	run: v.function(),
});

export const duplicate_command = (name: string) =>
	new Error(`Command name "${name}" is already taken.`);

export function registered_command(command: ExtensionSlashCommand) {
	if (!v.is(command_spec, command))
		throw new Error('Invalid slash command.');
	const { name, description, takes_args, changes, capture } = command;
	const details = { name, description, takes_args, changes };
	const metadata = listed_command(details);

	if (commands.some((entry) => entry.id === name))
		throw duplicate_command(name);

	return {
		metadata,
		command: {
			...details,
			capture: capture && {
				action: capture.action,
				parse: capture.parse.bind(capture),
			},
			get_argument_completions:
				command.get_argument_completions?.bind(command),
			run: command.run.bind(command),
		},
	};
}

const completion_options = v.array(
	v.object({
		id: v.string(),
		label: v.string(),
		description: v.optional(v.string(), ''),
	}),
);

export type CompletionHost = {
	registry: {
		command(
			name: string,
		): { command: ExtensionSlashCommand } | undefined;
		notify(message: string): void;
	};
	agent_rows: () => readonly AgentRow[];
};

export function registered_completion(
	name: string,
	prefix: string,
	{ registry, agent_rows }: CompletionHost,
) {
	const command = registry.command(name)?.command;

	if (!command?.get_argument_completions) return;

	try {
		const rows = Object.freeze(
			agent_rows().map(({ name, status, detail }) =>
				Object.freeze({ name, status, detail }),
			),
		);

		return v.parse(
			completion_options,
			command.get_argument_completions(prefix, {
				agent_rows: () => rows,
			}),
		);
	} catch {
		queueMicrotask(() =>
			registry.notify(`/${name} argument completion failed.`),
		);
	}
}
