import { thinking_values } from '@svarness/domain';
import { env_selection } from '@svarness/model';
import { resolve } from 'node:path';

export const usage = `Usage:
  svarness [options] [--] [prompt ...]
  svarness --list-models          list models by provider/model
  svarness --demo                 offline guided tour
  svarness eval verify|run|compare ...
                                  test models and workflows (svarness eval --help)
  svarness -v, --version          show the version
  svarness -h, --help             show this help

Options:
  --workspace DIR                 work in DIR instead of the current directory
  --approve | --no-approve        trust the workspace or not for this run
  -e, --extension FILE            load an extension for this run (repeatable)
  --model provider/model          choose the model for this session
  --thinking LEVEL                ${thinking_values.join(', ')}
  -r, --resume [id]               resume by id, or pick interactively without an id
  --no-session                    don't save the session (cannot resume)
  -p, --print                     print the reply and exit
  --mode text|json                choose the output format (implies --print)

A prompt starts the conversation. Use -- before a prompt starting with -.
Piping input implies --print. With a prompt, --print, --model or --thinking,
--resume requires an explicit session id instead of opening the picker.

The assistant reads and edits files and runs commands in the workspace.
Edits apply immediately and show as diffs; /undo reverts a turn's edits.
A trusted folder's .svarness/mcp.json may add MCP servers (/trust).`;

export type LiveLaunch = {
	kind: 'live';
	cwd: string;
	// Project trust for this run, from --approve or --no-approve.
	approve?: boolean;
	// Extension files named with -e, loaded for this run.
	extensions: string[];
	prompt?: string;
	print?: boolean;
	mode?: 'text' | 'json';
	model?: string;
	thinking?: (typeof thinking_values)[number];
	no_session?: boolean;
	// Without an id, open the interactive session picker.
	resume?: string | true;
};

type Launch =
	| { kind: 'demo' }
	| { kind: 'help' }
	| { kind: 'smoke' }
	| { kind: 'version' }
	| { kind: 'list-models' }
	// `svarness eval ...`: no UI; the arguments after `eval`.
	| { kind: 'eval'; args: string[] }
	| LiveLaunch;

function standalone(arg: string): Launch | undefined {
	if (arg === '--help' || arg === '-h') return { kind: 'help' };

	if (arg === '--version' || arg === '-v') return { kind: 'version' };

	if (arg === '--list-models') return { kind: 'list-models' };

	if (arg === '--demo') return { kind: 'demo' };

	// Hidden: check an installed package without a terminal (smoke.ts).
	if (arg === '--smoke') return { kind: 'smoke' };
}

function required(flag: string, value?: string) {
	if (!value?.trim() || value.startsWith('-'))
		throw new Error(`Missing value for ${flag}.\n\n${usage}`);

	return value;
}

export function parse_launch(args: string[], cwd: string): Launch {
	if (args[0] === 'eval')
		return { kind: 'eval', args: args.slice(1) };

	const live: LiveLaunch = {
		kind: 'live',
		cwd,
		approve: undefined,
		extensions: [],
	};

	const words: string[] = [];
	let launch: Launch | undefined;

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];

		// pnpm run start supplies --workspace even for standalone commands.
		if (arg === '--workspace') {
			live.cwd = resolve(live.cwd, required(arg, args[++i]));
			continue;
		}

		// Only the first non-workspace argument can select a command.
		if (launch && launch.kind !== 'live') throw new Error(usage);

		launch ??= standalone(arg) ?? live;

		if (launch.kind !== 'live') continue;

		if (arg === '--') {
			if (!args[i + 1]) throw new Error(usage);
			words.push(...args.slice(i + 1));
			break;
		}

		if (arg === '-e' || arg === '--extension')
			live.extensions.push(required(arg, args[++i]));
		else if (arg === '--approve' || arg === '--no-approve') {
			const value = arg === '--approve';

			if (live.approve === !value) throw new Error(usage);
			live.approve = value;
		} else if (arg === '-p' || arg === '--print') live.print = true;
		else if (arg === '--mode') {
			const mode = required(arg, args[++i]);

			if (mode !== 'text' && mode !== 'json') throw new Error(usage);

			live.mode = mode;
			live.print = true;
		} else if (arg === '--model') {
			const model = required(arg, args[++i]);

			if (!env_selection(model) || model !== model.trim())
				throw new Error(usage);

			live.model = model;
		} else if (arg === '--thinking') {
			const level = required(arg, args[++i]);
			live.thinking = thinking_values.find((v) => v === level);

			if (!live.thinking) throw new Error(usage);
		} else if (arg === '-r' || arg === '--resume') {
			if (live.resume) throw new Error(usage);
			const next = args[i + 1];
			live.resume =
				next === undefined || next.startsWith('-')
					? true
					: required(arg, args[++i]);
		} else if (arg === '--no-session') live.no_session = true;
		else if (arg.startsWith('-')) throw new Error(usage);
		else words.push(arg);
	}

	if (words.length) live.prompt = words.join(' ');

	if (live.resume && live.no_session) throw new Error(usage);

	if (
		live.resume === true &&
		(live.print || words.length || live.model || live.thinking)
	)
		throw new Error(usage);

	return launch ?? live;
}
