import * as v from 'valibot';
import {
	button_key_message,
	in_button_key_scope,
	unnamed_button_lines,
} from './buttons.ts';
import {
	declaration_findings,
	top_level_names,
	type Declared,
} from './declarations.ts';
import {
	button_key_exempt,
	declaration_exempt,
	raw_tag_exempt,
	renderer_only_exempt,
} from './drift-policy.ts';
import { vendored_paths } from './policy.ts';
import {
	in_raw_tag_scope,
	raw_tag_lines,
	raw_tag_message,
} from './raw-tags.ts';
import {
	renderer_only_app,
	renderer_only_message,
	touches_renderer,
} from './renderer-only.ts';
import {
	test_copy_findings,
	type TestWindow,
} from './test-copies.ts';

export const drift_checks = [
	'button_keys',
	'declarations',
	'test_copies',
	'raw_tags',
	'renderer_only',
] as const;

export type DriftCheck = (typeof drift_checks)[number];

export type DriftFinding = {
	check: DriftCheck;
	key: string;
	span?: { start: number; end: number };
	file: string;
	line: number;
	message: string;
};

export type DriftIssue = {
	file: string;
	line: number;
	message: string;
};

export type DriftBaseline = Readonly<
	Record<DriftCheck, Readonly<Record<string, number>>>
>;

const counts_schema = v.optional(
	v.record(v.string(), v.number()),
	{},
);

export const drift_baseline_schema = v.object({
	button_keys: counts_schema,
	declarations: counts_schema,
	test_copies: counts_schema,
	raw_tags: counts_schema,
	renderer_only: counts_schema,
});

export const drift_lower =
	'Run `pnpm run check:drift:lower` to record it.';

function counted(found: readonly DriftFinding[]) {
	const counts = new Map<
		string,
		{ first: DriftFinding; n: number }
	>();

	for (const item of found) {
		const id = `${item.check}\n${item.key}`;
		const known = counts.get(id);

		if (known) known.n++;
		else counts.set(id, { first: item, n: 1 });
	}

	return counts;
}

export function drift_issues(
	found: readonly DriftFinding[],
	baseline: DriftBaseline,
): DriftIssue[] {
	const issues: DriftIssue[] = [];
	const counts = counted(found);
	const reported_end = new Map<string, number>();

	for (const item of found) {
		const recorded = baseline[item.check][item.key] ?? 0;
		const n = counts.get(`${item.check}\n${item.key}`)?.n ?? 0;

		if (n <= recorded) continue;

		if (item.span) {
			const end = reported_end.get(item.file) ?? 0;
			reported_end.set(item.file, Math.max(end, item.span.end));

			if (item.span.start < end) continue;
		}

		issues.push({
			file: item.file,
			line: item.line,
			message: recorded
				? `${item.message} Found in ${n} places, up from ${recorded}; the recorded copies may only go away.`
				: item.message,
		});
	}

	for (const check of drift_checks) {
		for (const [key, recorded] of Object.entries(baseline[check])) {
			const now = counts.get(`${check}\n${key}`);

			if ((now?.n ?? 0) >= recorded) continue;

			issues.push({
				file: now?.first.file ?? 'tools/checks/drift-baseline.json',
				line: now?.first.line ?? 1,
				message: `${check} "${key}" is found in ${now?.n ?? 0} places, down from ${recorded}. ${drift_lower}`,
			});
		}
	}

	return issues;
}

export function lowered_drift(
	found: readonly DriftFinding[],
	baseline: DriftBaseline,
): DriftBaseline {
	const counts = counted(found);

	const lower = (check: DriftCheck) =>
		Object.fromEntries(
			Object.entries(baseline[check])
				.flatMap(([key, recorded]): [string, number][] => {
					const n = counts.get(`${check}\n${key}`)?.n ?? 0;

					return n ? [[key, Math.min(recorded, n)]] : [];
				})
				.sort(([a], [b]) => a.localeCompare(b)),
		);

	return {
		button_keys: lower('button_keys'),
		declarations: lower('declarations'),
		test_copies: lower('test_copies'),
		raw_tags: lower('raw_tags'),
		renderer_only: lower('renderer_only'),
	};
}

export const recordable_checks = [
	'raw_tags',
	'renderer_only',
] as const;

export function recorded_drift(
	found: readonly DriftFinding[],
	baseline: DriftBaseline,
): DriftBaseline {
	const counts = counted(found);

	const record = (check: (typeof recordable_checks)[number]) =>
		Object.fromEntries(
			[...counts]
				.flatMap(([id, { n }]): [string, number][] => {
					const [name, key] = id.split('\n');

					return name === check ? [[key!, n]] : [];
				})
				.sort(([a], [b]) => a.localeCompare(b)),
		);

	return {
		...baseline,
		raw_tags: record('raw_tags'),
		renderer_only: record('renderer_only'),
	};
}

export type DriftSources = {
	tests: TestWindow[];
	buttons: DriftFinding[];
	apps: DriftFinding[];
	declared: (Declared & { file: string; owner: string })[];
};

export function collect_drift(
	{
		file,
		owner,
		text,
	}: { file: string; owner: string; text: string },
	into: DriftSources,
) {
	if (
		in_button_key_scope(file) &&
		!button_key_exempt.some((entry) => entry.path === file)
	) {
		for (const line of unnamed_button_lines(file, text))
			into.buttons.push({
				check: 'button_keys',
				key: file,
				file,
				line,
				message: button_key_message,
			});
	}

	if (
		in_raw_tag_scope(file) &&
		!raw_tag_exempt.some((entry) => entry.path === file)
	) {
		for (const line of raw_tag_lines(file, text))
			into.apps.push({
				check: 'raw_tags',
				key: file,
				file,
				line,
				message: raw_tag_message,
			});
	}

	const app = renderer_only_app(file);

	if (
		app &&
		!renderer_only_exempt.some((entry) => entry.path === file) &&
		!touches_renderer(file, text, app)
	)
		into.apps.push({
			check: 'renderer_only',
			key: file,
			file,
			line: 1,
			message: renderer_only_message(app),
		});

	if (!vendored_paths.some((prefix) => file.startsWith(prefix))) {
		for (const declared of top_level_names(file, text))
			into.declared.push({ ...declared, file, owner });
	}
}

export function drift_findings(
	sources: DriftSources,
): DriftFinding[] {
	return [
		...sources.buttons,
		...sources.apps,
		...test_copy_findings(sources.tests),
		...declaration_findings(
			sources.declared,
			new Map(
				declaration_exempt.map((entry) => [
					entry.name,
					new Set(entry.paths),
				]),
			),
		),
	];
}
