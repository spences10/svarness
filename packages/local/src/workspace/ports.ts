import type { LocalWorkspace } from '@svarness/domain/harness-api';
import { realpath } from 'node:fs/promises';
import { create_command_runner } from '../shell.ts';
import { create_workspace_tools } from './tools.ts';

export type WorkspacePortsOptions = {
	hidden_env?: () => readonly string[];
};

export type CheckoutPorts = LocalWorkspace['ports'];

export async function create_workspace_ports(
	cwd: string,
	options: WorkspacePortsOptions = {},
): Promise<CheckoutPorts> {
	const root = await realpath(cwd);
	const tools = await create_workspace_tools(root);

	return {
		root,
		writer: tools.writer,
		...create_command_ports(root, options),
		views: { run: tools.view_script },
		tools: {
			read: tools.read,
			read_image: tools.read_image,
			read_text: tools.read_text,
			list: tools.list,
			listing: tools.listing,
			codemode: tools.codemode,
		},
	};
}

export function create_command_ports(
	root: string,
	options: WorkspacePortsOptions = {},
): Pick<CheckoutPorts, 'shell'> {
	return {
		shell: create_command_runner({
			cwd: root,
			hidden_env: options.hidden_env,
		}),
	};
}
