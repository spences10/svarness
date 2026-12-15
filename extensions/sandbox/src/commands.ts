import {
	extension_message as message,
	type ExtensionResult,
} from '@svarness/domain';
import { image_report } from './probe/report.ts';
import { image_text, network_text } from './setup/describe.ts';
import type { SandboxSetup } from './setup/session.ts';

export const sandbox_usage =
	'/sandbox · /sandbox key [provider] · /sandbox forget <provider> · /sandbox clean · /sandbox probe';

// What /sandbox says: each provider, whether agents may use it and why
// not, and where keys are stored. Never a key.
export function sandbox_status_text(setup: SandboxSetup) {
	const plan = setup.plan();
	const keys = setup.keys();

	const lines = setup.providers.map((entry) => {
		const ready = plan?.ready.find((r) => r.entry.id === entry.id);

		const skipped = plan?.skipped.find(
			(s) => s.entry.id === entry.id,
		);

		let state: string;

		if (ready) {
			const image = image_text(ready);

			state = `ready · network: ${network_text(ready.options.network)}${image ? ` · ${image}` : ''}`;
		} else if (skipped) state = skipped.reason;
		else if (!entry.key)
			state = `add ${entry.id} to Sandbox providers (F2)`;
		else state = keys[entry.id] ? 'key stored' : 'no key';

		return `${entry.label} (${entry.id}) · ${state}`;
	});

	const ignored = plan?.unknown.length
		? [
				`Not a sandbox provider, so ignored in Sandbox providers (F2): ${plan.unknown.join(', ')}. Providers: ${setup.providers.map((entry) => entry.id).join(', ')}.`,
			]
		: [];

	const images = image_report(
		setup.settings()?.images ?? {},
		setup.probes.results,
	);

	return [
		'Sandboxes · agents may run in these providers',
		...lines,
		...ignored,
		...(images.length
			? [
					`Images${setup.probes.running ? ' (probing now)' : ''}:`,
					...images.map((line) => `  ${line}`),
				]
			: []),
		`Keys are stored in ${setup.path}. Settings: F2, Sandbox rows.`,
		sandbox_usage,
	].join('\n');
}

// Starts probing every listed image in the background; /sandbox and
// F2 Sandbox show the results as they come.
function probe_now(setup: SandboxSetup) {
	const settings = setup.settings();

	if (!Object.keys(settings?.images ?? {}).length)
		throw new Error(
			'No images to probe: list them in Sandbox images (F2, Sandbox).',
		);
	setup.probes.run(true).catch(() => undefined);

	return 'Probing the listed images in the background. /sandbox shows what each has.';
}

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
		case 'probe':
			return message(probe_now(setup));
		default:
			throw new Error(`Usage: ${sandbox_usage}`);
	}
}
