import { resolve } from 'node:path';

export const usage = `Usage:
  pnpm start                                  offline demo in a temporary directory
  pnpm start [--workspace DIR] FILE -- COMMAND [ARG...]

Live mode sends FILE contents and your instruction to OpenAI. It uses your Pi
Codex login unless OPENAI_API_KEY is set for direct API access.
Accepting a proposal replaces FILE and runs your command from the workspace.
Declining does neither. Use a trusted project and check command.`;

type Launch = { kind: 'demo' | 'help' } | { kind: 'live'; cwd: string; path: string; command: string[] };

export function parse_launch(args: string[], cwd: string): Launch {
	if (args.length === 0 || (args.length === 1 && args[0] === '--demo')) return { kind: 'demo' };
	if (args.length === 1 && ['--help', '-h'].includes(args[0])) return { kind: 'help' };
	if (args[0] === '--workspace' && args[1]) {
		cwd = resolve(cwd, args[1]);
		args = args.slice(2);
	}
	const [path, separator, ...command] = args;
	if (!path || separator !== '--' || !command[0]) throw new Error(usage);
	return { kind: 'live', cwd, path, command };
}
