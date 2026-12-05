import type { AppServices } from './services';

export type Choice = {
	id: string;
	label: string;
	description: string;
};
export const commands: readonly Choice[] = [
	{ id: 'help', label: '/help', description: 'Browse commands' },
	{
		id: 'theme',
		label: '/theme',
		description: 'Choose a color theme',
	},
	{
		id: 'target',
		label: '/target',
		description: 'Select a file and check command',
	},
	{
		id: 'tools',
		label: '/tools',
		description: 'Show workspace tools and limits',
	},
	{
		id: 'history',
		label: '/history',
		description: 'Resume a workspace session',
	},
	{
		id: 'new',
		label: '/new',
		description: 'Start a fresh workspace session',
	},
	{
		id: 'codemode',
		label: '/codemode',
		description: 'Run read-only workspace JavaScript',
	},
];
export const review_commands: readonly Choice[] = [
	{
		id: 'amend',
		label: '/amend',
		description: 'Edit the proposed replacement',
	},
	{
		id: 'approve',
		label: '/approve',
		description: 'Apply the reviewed change',
	},
	{
		id: 'decline',
		label: '/decline',
		description: 'Discard the proposal without writing',
	},
];

export const tools_help = [
	'read · Read a file in the workspace.',
	'list · List entries in a workspace directory.',
	'codemode · Run bounded JavaScript with read/list. No shell, network or writes.',
	"Example: /codemode return await tools.list({path:'.'})",
	'Ask to create a file directly in chat. New files and edits both require approval. Opening a picker changes no files.',
].join('\n');

export function history_options(
	services?: AppServices,
	query?: string,
): Choice[] {
	return (services?.listSessions(query) ?? []).map(
		({ id, title, updated }) => ({
			id,
			label: title || 'Untitled session',
			description: new Date(updated).toLocaleString(),
		}),
	);
}

type Result =
	| { kind: 'help' | 'theme' | 'done' }
	| { kind: 'message'; text: string }
	| { kind: 'history'; options: Choice[] };
export async function run_command(
	text: string,
	configure: (spec: string) => Promise<void>,
	services?: AppServices,
): Promise<Result> {
	const [, name, args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;
	switch (name) {
		case '':
		case 'help':
			return { kind: 'help' };
		case 'theme':
			return { kind: 'theme' };
		case 'target':
			try {
				await configure(args);
			} catch (error) {
				throw new Error(
					'Target not changed · ' +
						(error instanceof Error ? error.message : String(error)),
				);
			}
			return { kind: 'done' };
		case 'tools':
			return { kind: 'message', text: tools_help };
		case 'history': {
			const options = history_options(services);
			return options.length
				? { kind: 'history', options }
				: {
						kind: 'message',
						text: 'No saved sessions in this workspace.',
					};
		}
		case 'new':
			if (!services) throw new Error('Session storage unavailable.');
			services.newSession();
			return {
				kind: 'message',
				text: 'Started a new workspace session.',
			};
		case 'codemode':
			if (!args) throw new Error('Usage: /codemode <JavaScript>');
			if (!services) throw new Error('Workspace tools unavailable.');
			return {
				kind: 'message',
				text: 'Codemode result · ' + (await services.runCode(args)),
			};
		default:
			throw new Error(
				`Unknown command /${name}. Type /help to browse.`,
			);
	}
}
