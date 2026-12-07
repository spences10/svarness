// What the model is told about sandboxes: only providers it can get
// (sandbox_plan's ready list) and the network each has, so it does not
// offer a sandbox that cannot open.
import type { SandboxNetwork } from '../types';
import type { ReadyProvider } from './plan';

export function network_text(network: SandboxNetwork | undefined) {
	if (!network || network === 'open')
		return "open (the provider's default access)";

	if (network === 'none' || !network.allow.length) return 'none';

	return `only ${network.allow.join(', ')}`;
}

/** Empty when no provider is ready, so nothing is said. */
export function sandbox_text(
	ready: readonly ReadyProvider[],
): string {
	if (!ready.length) return '';

	const providers = ready.map(
		({ entry, options }) =>
			`${entry.id} (${entry.label}; network: ${network_text(options.network)})`,
	);

	return [
		`Sandbox providers an agent can run in: ${providers.join('; ')}.`,
		"An agent in a sandbox runs its tools there without review of each action, in either edit mode; its changes come back on branch agents/<name>, which the user reviews when it finishes. Model keys and the repository's denylisted files never enter the sandbox.",
	].join(' ');
}
