// Asks before a shell command that may destroy work Git cannot restore.
// Copy to ~/.config/svarness/extensions/ to use it.
import type { ExtensionApi } from 'svarness';

export default function (svarness: ExtensionApi) {
	svarness.on('tool_call', async (call, ctx) => {
		if (call.name !== 'run_command') return;
		const command = svarness.helpers.text(call.input.command);
		const why = await svarness.helpers.destructive(command, ctx.cwd);

		if (why && !(await ctx.ui.confirm(`Run it? It ${why}.`, command)))
			return {
				block: true,
				reason: 'The user declined this command.',
			};
	});
}
