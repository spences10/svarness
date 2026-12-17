import type { ExtensionSlashCommand } from '@svarness/domain/extension-api';
import type { ExtensionCommand } from './types.ts';

export function listed_command({
	name,
	description,
	changes,
	takes_args,
}: Omit<ExtensionSlashCommand, 'run'>): ExtensionCommand {
	return {
		id: name,
		label: `/${name}`,
		description,
		changes,
		takes_args,
	};
}
