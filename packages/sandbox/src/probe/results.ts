// What probing the images found, kept in sandbox-probes.json beside
// sandboxes.json, by provider and image. Nothing in it is secret: a
// provider's key is recorded only as a short hash, to see it changed.
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import * as v from 'valibot';

/** One probe of one image. */
export type ProbeResult = {
	/** When it ran, in milliseconds since the epoch. */
	at: number;
	/** Hash of the provider's key then; empty for a provider with none. */
	key_id: string;
	/** What the image has, as one line; null when the probe failed. */
	contents: string | null;
	/** Required tools the image lacks (probe/script.ts). */
	missing: string[];
	/** Why the probe did not run; null when it did. */
	error: string | null;
	/** Something to know about the probe that did not fail it. */
	note: string | null;
};

/** Provider id, then image, to its latest probe. */
export type ProbeResults = Readonly<
	Record<string, Readonly<Record<string, ProbeResult>>>
>;

const probe_result_schema = v.object({
	at: v.number(),
	key_id: v.fallback(v.string(), ''),
	contents: v.fallback(v.nullable(v.string()), null),
	missing: v.fallback(v.array(v.string()), []),
	error: v.fallback(v.nullable(v.string()), null),
	note: v.fallback(v.nullable(v.string()), null),
});

const probe_file_schema = v.object({
	results: v.fallback(
		v.record(v.string(), v.record(v.string(), probe_result_schema)),
		{},
	),
});

export const sandbox_probes_path = (auth_path: string) =>
	join(dirname(auth_path), 'sandbox-probes.json');

/** A short hash of a provider's key; empty when it has none. */
export const key_id_of = (key: string | undefined) =>
	key
		? createHash('sha256').update(key).digest('hex').slice(0, 12)
		: '';

function read_text(path: string) {
	try {
		return readFileSync(path, 'utf8');
	} catch {
		return '';
	}
}

/** The stored probes. A missing or unreadable file holds none. */
export function read_probe_results(path: string): ProbeResults {
	if (!existsSync(path)) return {};

	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), probe_file_schema),
		read_text(path),
	);

	return parsed.success ? parsed.output.results : {};
}

export function save_probe_result(
	path: string,
	provider: string,
	image: string,
	result: ProbeResult,
) {
	const stored = read_probe_results(path);

	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		JSON.stringify(
			{
				results: {
					...stored,
					[provider]: { ...stored[provider], [image]: result },
				},
			},
			null,
			'\t',
		) + '\n',
	);
}

/**
 * What a probe says about using the image: not probed yet (usable), it
 * has what the hand-in needs, or why it cannot be used.
 */
export type ImageStatus =
	| { state: 'unprobed' }
	| { state: 'passed'; contents: string }
	| { state: 'failed'; reason: string };

export function image_status(
	result: ProbeResult | undefined,
): ImageStatus {
	if (!result) return { state: 'unprobed' };

	if (result.error)
		return {
			state: 'failed',
			reason: `probe failed: ${result.error}`,
		};

	if (result.missing.length)
		return {
			state: 'failed',
			reason: `no ${result.missing.join(' or ')}, which the hand-in runs`,
		};

	return { state: 'passed', contents: result.contents ?? '' };
}

/** When to probe: Off, On change, Daily, Weekly (Sandbox probe, F2). */
export type ProbeSchedule = 'off' | 'change' | 'daily' | 'weekly';

export const probe_schedules: readonly ProbeSchedule[] = [
	'off',
	'change',
	'daily',
	'weekly',
];

const probe_day_ms = 24 * 60 * 60 * 1000;

/**
 * Whether an image is due a probe. Off: never. Otherwise when it has
 * none or its provider's key changed since; Daily and Weekly also when
 * the last is that old.
 */
export function probe_due(
	schedule: ProbeSchedule,
	result: ProbeResult | undefined,
	key_id: string,
	now: number,
) {
	if (schedule === 'off') return false;

	if (!result || result.key_id !== key_id) return true;

	if (schedule === 'daily') return now - result.at >= probe_day_ms;

	return schedule === 'weekly' && now - result.at >= 7 * probe_day_ms;
}
