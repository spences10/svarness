import { resolve } from 'node:path';

export const usage = `Usage:
  svarness [--workspace DIR] [--approve | --no-approve] [-e FILE]...
  svarness --demo                 offline guided tour
  svarness eval run|compare ...   measure models on your project's eval
                                  cases (svarness eval --help)

The assistant reads and edits files and runs commands in the workspace.
Edits apply immediately and show as diffs; /undo reverts a turn's edits.
--approve or --no-approve trusts the workspace, or not, for this run only:
a trusted folder's .svarness/mcp.json may add MCP servers (/trust).
-e FILE loads an extension file of your own for this run (/extensions).`;

type Launch =
	| { kind: 'demo' }
	| { kind: 'help' }
	| { kind: 'smoke' }
	// `svarness eval ...`: no UI; the arguments after `eval`.
	| { kind: 'eval'; args: string[] }
	| {
			kind: 'live';
			cwd: string;
			// Project trust for this run, from --approve or --no-approve.
			approve?: boolean;
			// Extension files named with -e, loaded for this run.
			extensions: string[];
	  };

export function parse_launch(args: string[], cwd: string): Launch {
	if (args[0] === 'eval')
		return { kind: 'eval', args: args.slice(1) };

	let demo = false;
	let approve: boolean | undefined;
	const extensions: string[] = [];

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];

		if (arg === '--help' || arg === '-h') return { kind: 'help' };

		// Hidden, not in usage: runs part of the tour without a terminal to
		// check an installed package (see smoke.ts).
		if (arg === '--smoke') return { kind: 'smoke' };

		if (arg === '--demo') demo = true;
		else if (arg === '--workspace' && args[i + 1])
			cwd = resolve(cwd, args[++i]);
		else if ((arg === '-e' || arg === '--extension') && args[i + 1])
			extensions.push(args[++i]);
		else if (arg === '--approve' || arg === '--no-approve') {
			const value = arg === '--approve';

			if (approve === !value) throw new Error(usage);
			approve = value;
		} else throw new Error(usage);
	}

	return demo
		? { kind: 'demo' }
		: { kind: 'live', cwd, approve, extensions };
}
