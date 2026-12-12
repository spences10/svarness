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
	shared_text_exempt,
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
	shared_text_findings,
	text_pieces,
	twin_app_of,
	type TextPiece,
} from './shared-text.ts';
import type { ParsedSource } from './source.ts';

/**
 * Checks for the same thing kept in two places, or a key it should name
 * and does not. Each existing case is debt recorded in
 * `tools/checks/drift-baseline.json`, which may only shrink; a case
 * kept on purpose goes in that check's exempt list in policy.ts.
 */
export const drift_checks = [
	'button_keys',
	'shared_text',
	'declarations',
	'raw_tags',
	'renderer_only',
] as const;

export type DriftCheck = (typeof drift_checks)[number];

/** One case a drift check found, at one place in the code. */
export type DriftFinding = {
	check: DriftCheck;
	/** What the baseline records: a file, a text or a name. */
	key: string;
	file: string;
	line: number;
	message: string;
};

export type DriftIssue = {
	file: string;
	line: number;
	message: string;
};

// v.record drops valid declaration names such as constructor and __proto__.
const counts_schema = v.custom<Readonly<Record<string, number>>>(
	(value) =>
		v.is(v.object({}), value) &&
		!Array.isArray(value) &&
		Object.values(value).every(Number.isFinite),
);

/** A missing check is new; an empty one has no recorded debt. */
export const drift_baseline_schema = v.object(
	v.entriesFromList(drift_checks, v.optional(counts_schema)),
);

export type DriftBaseline = Readonly<
	v.InferOutput<typeof drift_baseline_schema>
>;

export const drift_lower =
	'Run `pnpm run check:drift:lower` to record it.';

function grouped(found: readonly DriftFinding[]) {
	const groups = new Map(
		drift_checks.map((check) => [
			check,
			new Map<string, DriftFinding[]>(),
		]),
	);

	for (const item of found) {
		const by_key = groups.get(item.check)!;
		const items = by_key.get(item.key) ?? [];
		items.push(item);
		by_key.set(item.key, items);
	}

	return groups;
}

/**
 * What fails: a finding the baseline does not list, a key found in more
 * places than recorded, and a recorded key found in fewer (or none), so
 * the baseline can only go down.
 */
export function drift_issues(
	found: readonly DriftFinding[],
	baseline: DriftBaseline,
): DriftIssue[] {
	const issues: DriftIssue[] = [];
	const groups = grouped(found);

	for (const item of found) {
		const prior = baseline[item.check];

		const recorded =
			prior && Object.hasOwn(prior, item.key) ? prior[item.key] : 0;

		const n = groups.get(item.check)?.get(item.key)?.length ?? 0;

		if (n > recorded)
			issues.push({
				file: item.file,
				line: item.line,
				message: recorded
					? `${item.message} Found in ${n} places, up from ${recorded}; the recorded copies may only go away.`
					: item.message,
			});
	}

	for (const [check, by_key] of groups) {
		const prior = baseline[check] ?? {};

		for (const [key, recorded] of Object.entries(prior)) {
			const now = by_key.get(key) ?? [];

			if (now.length >= recorded) continue;

			issues.push({
				file: now[0]?.file ?? 'tools/checks/drift-baseline.json',
				line: now[0]?.line ?? 1,
				message: `${check} "${key}" is found in ${now.length} places, down from ${recorded}. ${drift_lower}`,
			});
		}
	}

	return issues;
}

const sorted_counts = (entries: [string, number][]) =>
	Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));

/** Lower existing entries and drop fixed ones. Never add a check or key. */
export function lowered_drift(
	found: readonly DriftFinding[],
	baseline: DriftBaseline,
): DriftBaseline {
	const next = { ...baseline };

	for (const [check, by_key] of grouped(found)) {
		const prior = baseline[check];

		if (!prior) continue;
		const entries: [string, number][] = [];

		for (const [key, recorded] of Object.entries(prior)) {
			const now = by_key.get(key);

			if (now) entries.push([key, Math.min(recorded, now.length)]);
		}

		next[check] = sorted_counts(entries);
	}

	return next;
}

/** Record each new check once, even when it finds no debt. */
export function recorded_drift(
	found: readonly DriftFinding[],
	baseline: DriftBaseline,
): DriftBaseline {
	const next = { ...baseline };

	for (const [check, by_key] of grouped(found)) {
		if (Object.hasOwn(baseline, check)) continue;
		next[check] = sorted_counts(
			[...by_key].map(([key, items]) => [key, items.length]),
		);
	}

	return next;
}

/** What the drift checks read from each source file, before comparing. */
export type DriftSources = {
	/** Buttons that name no key; the baseline decides which fail. */
	buttons: DriftFinding[];
	/** Raw renderer elements and renderer-free app files, likewise. */
	apps: DriftFinding[];
	/** Text the twin apps write, compared across them afterwards. */
	texts: (TextPiece & { file: string })[];
	/** Top-level names, compared across packages afterwards. */
	declared: (Declared & { file: string; owner: string })[];
};

/**
 * Read one source file (not a test) for the drift checks. `owner` is
 * the package or app it belongs to.
 */
export function collect_drift(
	input: ParsedSource,
	owner: string,
	into: DriftSources,
) {
	const { file } = input;

	if (
		in_button_key_scope(file) &&
		!button_key_exempt.some((entry) => entry.path === file)
	) {
		for (const line of unnamed_button_lines(input))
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
		for (const line of raw_tag_lines(input))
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
		!touches_renderer(input, app)
	)
		into.apps.push({
			check: 'renderer_only',
			key: file,
			file,
			line: 1,
			message: renderer_only_message(app),
		});

	if (twin_app_of(file)) {
		for (const piece of text_pieces(input))
			into.texts.push({ ...piece, file });
	}

	if (!vendored_paths.some((prefix) => file.startsWith(prefix))) {
		for (const declared of top_level_names(input))
			into.declared.push({ ...declared, file, owner });
	}
}

/** Every drift finding, once all files have been read. */
export function drift_findings(
	sources: DriftSources,
): DriftFinding[] {
	return [
		...sources.buttons,
		...sources.apps,
		...shared_text_findings(
			sources.texts,
			new Set(shared_text_exempt.map((entry) => entry.text)),
		),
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
