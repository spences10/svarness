import type { SandboxImages } from '../setup/settings.ts';
import {
	image_status,
	type ImageStatus,
	type ProbeResults,
} from './results.ts';

function said_of(status: ImageStatus) {
	if (status.state === 'passed') return `passed · ${status.contents}`;

	if (status.state === 'failed') return `not used · ${status.reason}`;

	return 'not probed yet · usable until a probe says otherwise';
}

export function image_report(
	images: Readonly<SandboxImages>,
	results: ProbeResults,
): string[] {
	return Object.entries(images).flatMap(([provider, names]) =>
		names.map((image) => {
			const status = image_status(results[provider]?.[image]);

			const note = results[provider]?.[image]?.note;

			return `${provider} ${image} · ${said_of(status)}${note ? ` · ${note}` : ''}`;
		}),
	);
}
