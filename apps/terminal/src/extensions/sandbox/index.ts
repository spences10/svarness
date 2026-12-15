import { sandbox_commands } from '@svarness/app/extensions/commands';
import { sandbox_command, SandboxSetup } from '@svarness/sandbox';
import { extension_panel, type Extension } from '../extension.ts';
import CleanPanel from './clean-panel.svelte';
import KeyPanel from './key-panel.svelte';

// Sandbox providers' keys, what agents may use, and clean-up of the
// sandboxes left by this session at start or the workspace on request.
export const sandbox: Extension<SandboxSetup> = {
	id: 'sandbox',
	switch: {
		label: 'Sandboxes',
		hint: 'Manage remote workspaces for agents. Turning this off does not stop running sandboxes.',
	},
	commands: sandbox_commands,
	// Its keys sit beside the model credentials.
	start: (live) => new SandboxSetup(live),
	mount(host, setup) {
		let closed = false;

		const session = setup?.session();

		async function start() {
			if (!setup) return;

			if (setup.ready) await setup.ready;

			if (closed) return;
			setup.probes.soon();

			if (
				!session ||
				setup.session() !== session ||
				!setup.prompt_left_over()
			)
				return;
			const found = await setup.left_over(session);

			if (
				!closed &&
				setup.session() === session &&
				found.sandboxes.length
			)
				host.open_panel(
					extension_panel(CleanPanel, { setup, found }),
				);
		}

		// A provider that cannot be reached now is reported by /sandbox clean.
		start().catch(() => undefined);

		return {
			async run(_command, args) {
				await setup?.ready;

				return sandbox_command(args, setup);
			},
			panel(id) {
				if (!setup) return undefined;

				if (id === 'clean')
					return extension_panel(CleanPanel, { setup });

				const [panel, provider] = id.split(':');

				return panel === 'key'
					? extension_panel(KeyPanel, { setup, provider })
					: undefined;
			},
			dispose: () => void (closed = true),
		};
	},
};
