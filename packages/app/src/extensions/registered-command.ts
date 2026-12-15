import type { ExtensionSlashCommand } from '@svarness/domain/extension-api';
import * as v from 'valibot';
import { commands } from '../commands/commands.ts';
import { extension_commands, listed_command } from './commands.ts';
import type { ExtensionCommand } from './types.ts';

const command_spec = v.object({
	name: v.pipe(v.string(), v.regex(/^[\p{L}\p{N}_-]+$/u)),
	description: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	takes_args: v.optional(v.boolean()),
	changes: v.optional(v.boolean()),
	run: v.function(),
});

export const duplicate_command = (name: string) =>
	new Error(`Command name "${name}" is already taken.`);

// Only the bundled owner may fill a reserved slot, with its published metadata.
export function registered_command(
	command: ExtensionSlashCommand,
	owned: readonly ExtensionCommand[],
) {
	if (!v.is(command_spec, command))
		throw new Error('Invalid slash command.');
	const { name, description, takes_args, changes } = command;
	const details = { name, description, takes_args, changes };
	const metadata = listed_command(details);
	const reserved = commands.find((entry) => entry.id === name);

	if (reserved) {
		const matches = (entry: ExtensionCommand) =>
			entry.id === name &&
			entry.label === metadata.label &&
			entry.description === description &&
			entry.takes_args === takes_args &&
			entry.changes === changes;

		if (
			!extension_commands.includes(reserved) ||
			!matches(reserved) ||
			!owned.some(matches)
		)
			throw duplicate_command(name);
	}

	return {
		metadata,
		command: { ...details, run: command.run.bind(command) },
	};
}
