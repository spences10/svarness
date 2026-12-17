import type {
	ExtensionApi,
	ExtensionWorkflowProvider,
} from 'svarness';
import {
	project_text,
	recommendation,
	workflow_tool,
} from './advice.ts';

const eval_guide = [
	'/eval save [name] · Save the latest turn that changed files as a case.',
	'/eval turns · List file-changing turns in this session.',
	'/eval recommend [case] · Compare models and check session history.',
	'/eval help · Choose a turn and add a check.',
].join('\n');

const save_help = [
	'/eval save [name] [--turn N] [-- command args…]',
	'/eval save fix --turn 2 -- node --test "login test.js"',
	'Use /eval turns for numbers. Without a name, the session title or prompt supplies one.',
	'After --, whitespace separates arguments outside single or double quotes. Adjacent parts join. No shell or escapes; quote literal backslashes.',
	'Saves the prompt and optional check in .svarness/evals/<name>/case.json without running the check. Keep secrets out.',
].join('\n');

async function eval_command(
	args: string,
	host: Parameters<ExtensionWorkflowProvider['command']>[1],
) {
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

	const command = args.trim();

	if (command === 'turns') return host.turns();

	if (command === 'help') return save_help;

	return eval_guide;
}

export default function register_workflows(
	api: Pick<ExtensionApi, 'register_workflows'>,
) {
	api.register_workflows({
		description:
			'Compare models and save eval cases · recommend, save, turns, help',
		command: eval_command,
		advice: workflow_tool,
	});
}
