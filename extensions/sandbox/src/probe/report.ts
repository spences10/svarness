// What the probes found, per listed image, as the lines `/sandbox` and
// the Sandbox panel (F2) show.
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

/** One line per listed image: its provider, name and what a probe said. */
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
