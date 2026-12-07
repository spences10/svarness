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

/**
 * What the image a provider starts from has, from its probe, so the
 * model does not assume a tool the image lacks. Empty when the
 * provider's own default image is used.
 */
export function image_text(
	ready: Pick<ReadyProvider, 'options' | 'image_contents'>,
) {
	const { image } = ready.options;

	if (!image) return '';

	return ready.image_contents
		? `image ${image}: ${ready.image_contents}`
		: `image ${image}, not probed: what it has is unknown, so check before assuming a tool`;
}

/** Empty when no provider is ready, so nothing is said. */
export function sandbox_text(
	ready: readonly ReadyProvider[],
): string {
	if (!ready.length) return '';

	const providers = ready.map((one) => {
		const image = image_text(one);

		return `${one.entry.id} (${one.entry.label}; network: ${network_text(one.options.network)}${image ? `; ${image}` : ''})`;
	});

	return [
		`Sandbox providers an agent can run in: ${providers.join('; ')}.`,
		"An agent in a sandbox runs its tools there without review of each action, in either edit mode; its changes come back on branch agents/<name>, which the user reviews when it finishes. Model keys and the repository's denylisted files never enter the sandbox.",
	].join(' ');
}
