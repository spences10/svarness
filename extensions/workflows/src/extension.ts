import type {
	HarnessApi,
	ExtensionContext,
	ExtensionReplay,
	ExtensionToolDescriptor,
	ExtensionWorkflowSources,
} from 'svarness';
import {
	project_text,
	recommendation,
	workflow_advice,
} from './advice.ts';
import {
	eval_capture,
	save_action,
	save_result,
	turn_list,
} from './capture.ts';
import { preview_comparison } from './comparison.ts';
import { workflow_tool } from './tool.ts';

export { compare_offline, preview_comparison } from './comparison.ts';

const compare_help =
	'/eval compare preview [attempts] · Preview offline solo and team checks without starting agents.';

const eval_guide = [
	'/eval save [name] · Save the latest turn that changed files as a case.',
	'/eval turns · List file-changing turns in this session.',
	'/eval recommend [case] · Compare models and check session history.',
	compare_help,
	'/eval help · Choose a turn and add a check.',
].join('\n');

const save_help = [
	compare_help,
	'/eval save [name] [--turn N] [-- command args…]',
	'/eval save fix --turn 2 -- node --test "login test.js"',
	'Use /eval turns for numbers. Without a name, the session title or prompt supplies one.',
	'After --, whitespace separates arguments outside single or double quotes. Adjacent parts join. No shell or escapes; quote literal backslashes.',
	'Saves the prompt and optional check in .svarness/evals/<name>/case.json without running the check. Keep secrets out.',
].join('\n');

// Older hosts return the formatted turn list and receipt directly.
type LegacyReplay = {
	turns(): string;
	save_requested_case(): Promise<string | undefined>;
};

export async function eval_command(
	args: string,
	{
		signal,
		replay,
	}: {
		signal: AbortSignal;
		replay?: ExtensionContext['replay'] | LegacyReplay;
	},
	host?: ExtensionWorkflowSources,
) {
	signal.throwIfAborted();
	const command = args.trim();

	if (command === 'help') return save_help;
	if (/^compare(?:\s|$)/.test(command)) {
		const match = /^compare\s+preview(?:\s+(\d+))?$/.exec(command);
		if (!match) return compare_help;
		return preview_comparison(Number(match[1] ?? 1));
	}
	if (!host) return eval_guide;
	if (command === 'turns')
		return replay ? turn_list(replay.turns()) : eval_guide;

	if (!args)
		return `${await project_text(host)}\n\n${eval_guide}\nAsk “Which model should I try for this project?”`;

	const match = /^recommend(?:\s+(\S+))?$/.exec(args);

	if (match) {
		if (
			match[1] &&
			!new RegExp(host.case_name_pattern).test(match[1])
		)
			return eval_guide;

		return recommendation(host, match[1]);
	}

	if (command.split(/\s/, 1)[0] !== save_action) return eval_guide;
	const saved = await replay?.save_requested_case();
	signal.throwIfAborted();

	return saved === undefined ? eval_guide : save_result(saved);
}

// Older hosts supply their own bound descriptor instead of bind().
type LegacyTool = ExtensionWorkflowSources & {
	readonly tool: ExtensionToolDescriptor;
};

export default function workflows(
	api: Pick<HarnessApi, 'register_command' | 'register_tool'> & {
		readonly replay?: ExtensionReplay | LegacyTool;
	},
) {
	const { replay } = api;
	api.register_command({
		name: 'eval',
		description:
			'Compare models and save eval cases · compare preview, recommend, save, turns, help',
		changes: true,
		takes_args: true,
		capture: replay && eval_capture(replay.case_name_pattern),
		run: (args, ctx) => eval_command(args, ctx, replay),
	});

	if (replay) {
		const advice = workflow_advice(replay);
		api.register_tool(advice);
		api.register_tool(
			'bind' in replay
				? workflow_tool(replay, advice.name)
				: replay.tool,
		);
	}
}
