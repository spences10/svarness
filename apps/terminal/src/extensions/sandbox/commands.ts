import { network_text, sandbox_providers } from '@svarness/sandbox';
import type { ExtensionResult } from '../extension';
import type { SandboxSetup } from './setup';

export const sandbox_usage =
	'/sandbox · /sandbox key [provider] · /sandbox forget <provider> · /sandbox clean';

// What /sandbox says: each provider, whether agents may use it and why
// not, and where keys are stored. Never a key.
export function sandbox_status_text(setup: SandboxSetup) {
	const plan = setup.plan();
	const keys = setup.keys();

	const lines = sandbox_providers.flatMap((entry) => {
		const ready = plan?.ready.find((r) => r.entry.id === entry.id);

		const skipped = plan?.skipped.find(
			(s) => s.entry.id === entry.id,
		);

		if (!ready && !skipped && !entry.key) return [];

		let state: string;

		if (ready)
			state = `ready · network: ${network_text(ready.options.network)}`;
		else if (skipped) state = skipped.reason;
		else state = keys[entry.id] ? 'key stored' : 'no key';

		return [`${entry.label} (${entry.id}) · ${state}`];
	});

	return [
		'Sandboxes · agents may run in these providers',
		...lines,
		`Keys are stored in ${setup.path}. Settings: F2, Sandbox rows.`,
		sandbox_usage,
	].join('\n');
}

const message = (text: string): ExtensionResult => ({
	kind: 'message',
	text,
});

export function sandbox_command(
	args: string,
	setup: SandboxSetup | undefined,
): ExtensionResult {
	if (!setup)
		throw new Error('Sandboxes are unavailable in the offline demo.');

	const [action = '', id = ''] = args.trim().split(/\s+/);

	switch (action) {
		case '':
		case 'status':
			return message(sandbox_status_text(setup));
		case 'key':
			if (id && !setup.keyed_entries().some((e) => e.id === id))
				throw new Error(
					`No sandbox provider ${id}. Providers: ${setup
						.keyed_entries()
						.map((e) => e.id)
						.join(', ')}.`,
				);

			return { kind: 'panel', panel: id ? `key:${id}` : 'key' };
		case 'forget':
			if (!id) throw new Error('Usage: /sandbox forget <provider>');

			return message(
				setup.forget(id)
					? `Removed the stored ${id} key from ${setup.path}.`
					: `No ${id} key was stored.`,
			);
		case 'clean':
			return { kind: 'panel', panel: 'clean' };
		default:
			throw new Error(`Usage: ${sandbox_usage}`);
	}
}
