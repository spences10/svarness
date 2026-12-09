import type { Step } from './step.ts';

export const shell: Step = async (ctx) => {
	const { say, run, head, next, has_git, unavailable } = ctx;
	const { on_command } = ctx.input;
	await head();

	if (!on_command) return unavailable('Shell commands');

	const command = has_git ? 'git status --short' : 'ls';
	await say(
		`The model can run shell commands with \`run_command\`. I am running \`${command}\`, which only reads.\n\n`,
	);

	const result = await run('run_command', async () => {
		const { text } = await on_command({
			command,
			timeout_seconds: 20,
		});

		return text;
	});

	await say(
		[
			result.includes('declined') || result.includes('Declined')
				? 'You declined it, so it did not run.'
				: 'The command block above shows the command, its status, exit code and time. Click `▶ Output` or press Ctrl+O to see the end of its output.',
			'',
			'- In auto mode a command runs at once. In ask mode it waits in the review panel (Enter runs it, A runs it and switches to auto, Esc declines).',
			'- Shell review (F2) set to Review destructive also reviews, in auto mode, commands that may destroy work Git cannot restore (deleting untracked or changed files, `git clean`, force pushes) and says which rule matched.',
			'- Shell review set to Always review reviews commands in every mode, except plain ones on the Shell allowlist such as `git status` and `ls`.',
			'- Commands run as you, with your network access. The file guardrails do not apply to them.',
			'',
			'Try: Shift+Tab to ask mode, then `run a command` again to see the review.',
			'',
			next(),
		].join('\n'),
	);
};
