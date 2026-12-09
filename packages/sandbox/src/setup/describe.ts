// What the model sees when choosing an agent's workspace.
import type { SandboxNetwork } from '../types.ts';
import type { ReadyProvider } from './plan.ts';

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

	const remote = ready.flatMap(({ entry }) =>
		entry.id === 'fake' ? [] : [entry.id],
	);

	const guidance = [
		`Sandbox providers an agent can run in: ${providers.join('; ')}.`,
	];

	if (remote.length)
		guidance.push(
			`Set workspace to ${remote.join(' or ')} for untrusted code or when you need its network policy. There, the host's model and sandbox provider keys and denylisted files stay out.`,
		);

	if (remote.length < ready.length)
		guidance.push(
			'Use fake only for trusted tests or demos: its commands run on the host without filesystem isolation.',
		);

	guidance.push(
		'Extension tools stay on the host. Leave push or deploy steps on the host.',
		'The agent runs in auto mode even if the session is in ask mode. The user reviews changes on agents/<name> rather than approving each action.',
	);

	return guidance.join(' ');
}
