import { extension_panel, type Extension } from '../extension.ts';
import CleanPanel from './clean-panel.svelte';
import { sandbox_command } from './commands.ts';
import KeyPanel from './key-panel.svelte';
import { SandboxSetup } from './setup.ts';

// Sandbox providers' keys, what agents may use, and clean-up of the
// sandboxes left by this session at start or the workspace on request.
export const sandbox: Extension<SandboxSetup> = {
	id: 'sandbox',
	commands: [
		{
			id: 'sandbox',
			label: '/sandbox',
			description:
				'Sandbox providers for agents · key, forget, clean, probe, status',
			takes_args: true,
		},
	],
	// Its keys sit beside the model credentials.
	start: (live) => new SandboxSetup(live),
	mount(host, setup) {
		let closed = false;

		// Images due a probe are probed in the background.
		setup?.probes.soon();

		const session = setup?.session();

		if (setup && session && setup.prompt_left_over())
			setup.left_over(session).then(
				(found) => {
					if (
						!closed &&
						setup.session() === session &&
						found.sandboxes.length
					)
						host.open_panel(
							extension_panel(CleanPanel, { setup, found }),
						);
				},
				// A provider that cannot be reached now is not worth an error
				// at start; /sandbox clean reports it.
				() => undefined,
			);

		return {
			run: (_command, args) => sandbox_command(args, setup),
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
	web: {
		terminal_only:
			'keys are entered, sandboxes deleted and images probed in the terminal, which holds the keys; the browser twin never sees one',
	},
};
