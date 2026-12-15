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

	const code =
		"const files = await tools.list({path: '.'});\nreturn { entries: files.split('\\n').length };";

	await run(
		'codemode',
		() => ctx.tools.codemode(code, ctx.input.signal),
		{ code },
	);

	await say(
		[
			'Each command stays in place as it finishes. Click it for output, or press Ctrl+O for the newest output. Click the output to close it, or drag to select text. F2 → Appearance → Reduce motion skips the animation here and when you open the / menu.',
			'',
			'- Type `! ls` to share the output on your next turn, or `!! ls` to keep it on screen only. Neither asks the model.',
			'- A command runs at once, even during a reply, as you and with your network access. Esc stops the newest composer command first.',
			'- Hidden env vars (F2) lists the variables taken out of its environment, such as tokens and keys.',
			'- A command stops after its time limit, and the model reads the end of long output.',
			'',
			'Codemode runs JavaScript instead of a shell command. Open its row to see the highlighted script and result. Direct MCP calls also highlight JSON results.',
			'',
			next(),
		].join('\n'),
	);
};
