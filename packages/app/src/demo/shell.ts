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

	await run('run_command', async () => {
		const { text } = await on_command({
			command,
			timeout_seconds: 20,
		});

		return text;
	});

	await say(
		[
			'The command block above shows the command, its status, exit code and time. Click `▶ Output` or press Ctrl+O to see the end of its output.',
			'',
			'- A command runs at once, as you, with your network access. Esc stops the turn.',
			'- Hidden env vars (F2) lists the variables taken out of its environment, such as tokens and keys.',
			'- A command stops after its time limit, and the model reads the end of long output.',
			'',
			'Try: `run a command` again, then Ctrl+O to fold the output.',
			'',
			next(),
		].join('\n'),
	);
};
