import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import * as v from 'valibot';

export type ProbeResult = {
	at: number;
	key_id: string;
	contents: string | null;
	missing: string[];
	error: string | null;
	note: string | null;
};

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

export type ProbeSchedule = 'off' | 'change' | 'daily' | 'weekly';

export const probe_schedules: readonly ProbeSchedule[] = [
	'off',
	'change',
	'daily',
	'weekly',
];

const probe_day_ms = 24 * 60 * 60 * 1000;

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
