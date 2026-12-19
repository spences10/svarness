import type {
	CommandReport,
	ExtensionContext,
	ExtensionWorkflowSources,
	HarnessApi,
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

const preview = {
	command: '/eval compare preview [attempts]',
	description:
		'Preview offline solo and team checks without starting agents.',
};
const eval_guide: CommandReport = {
	title: 'Project evals',
	sections: [],
	actions: [
		{
			command: '/eval save [name]',
			description:
				'Save the latest turn that changed files as a case.',
		},
		{
			command: '/eval turns',
			description: 'List file-changing turns in this session.',
		},
		{
			command: '/eval recommend [case]',
			description: 'Compare models and check session history.',
		},
		preview,
		{
			command: '/eval help',
			description: 'Choose a turn and add a check.',
		},
	],
};
const save_help: CommandReport = {
	title: 'Save an eval case',
	summary: '/eval save [name] [--turn N] [-- command args…]',
	sections: [
		{
			text: 'Use /eval turns for numbers. Without a name, the session title or prompt supplies one.',
		},
		{
			title: 'Example',
			text: '/eval save fix --turn 2 -- node --test "login test.js"',
		},
		{
			title: 'Arguments',
			text: 'After --, whitespace separates arguments outside single or double quotes. Adjacent parts join. No shell or escapes; quote literal backslashes.',
		},
		{
			title: 'Saved files',
			text: 'Saves the prompt and optional check in .svarness/evals/<name>/case.json without running the check. Keep secrets out.',
		},
	],
	actions: [preview],
};

export async function eval_command(
	args: string,
	{
		signal,
		replay,
	}: {
		signal: AbortSignal;
		replay?: ExtensionContext['replay'];
	},
	host?: ExtensionWorkflowSources,
): Promise<CommandReport> {
	signal.throwIfAborted();
	const command = args.trim();

	if (command === 'help') return save_help;
	if (/^compare(?:\s|$)/.test(command)) {
		const match = /^compare\s+preview(?:\s+(\d+))?$/.exec(command);
		if (!match)
			return {
				title: 'Offline comparison',
				sections: [],
				actions: [preview],
			};
		return {
			title: 'Comparison preview',
			sections: [{ text: preview_comparison(Number(match[1] ?? 1)) }],
		};
	}
	if (!host) return eval_guide;
	if (command === 'turns')
		return replay ? turn_list(replay.turns()) : eval_guide;

	if (!args)
		return {
			...eval_guide,
			sections: [
				{ text: await project_text(host) },
				{ text: 'Ask “Which model should I try for this project?”' },
			],
		};

	const match = /^recommend(?:\s+(\S+))?$/.exec(args);

	if (match) {
		if (
			match[1] &&
			!new RegExp(host.case_name_pattern).test(match[1])
		)
			return eval_guide;

		return {
			title: 'Model recommendation',
			sections: (await recommendation(host, match[1])).map(
				(text) => ({ text }),
			),
		};
	}

	if (command.split(/\s/, 1)[0] !== save_action) return eval_guide;
	const saved = await replay?.save_requested_case();
	signal.throwIfAborted();

	return saved === undefined ? eval_guide : save_result(saved);
}

export default function workflows(
	api: Pick<
		HarnessApi,
		'register_command' | 'register_tool' | 'replay'
	>,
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
		api.register_tool(workflow_tool(replay, advice.name));
	}
}
