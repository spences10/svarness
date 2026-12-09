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
	shared_text_exempt,
} from './drift-policy.ts';
import { vendored_paths } from './policy.ts';
import {
	shared_text_findings,
	text_pieces,
	twin_app_of,
	type TextPiece,
} from './shared-text.ts';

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

/** How many places each recorded case is found in, by check and key. */
export type DriftBaseline = Readonly<
	Record<DriftCheck, Readonly<Record<string, number>>>
>;

const counts_schema = v.optional(
	v.record(v.string(), v.number()),
	{},
);

export const drift_baseline_schema = v.object({
	button_keys: counts_schema,
	shared_text: counts_schema,
	declarations: counts_schema,
});

export const drift_lower =
	'Run `pnpm run check:drift:lower` to record it.';

/** How many findings share each check and key. */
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
	const counts = counted(found);

	for (const item of found) {
		const recorded = baseline[item.check][item.key] ?? 0;
		const n = counts.get(`${item.check}\n${item.key}`)?.n ?? 0;

		if (n > recorded)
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

/**
 * The baseline with each entry lowered to what is found now and entries
 * no longer found removed. Never adds or raises one.
 */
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
		shared_text: lower('shared_text'),
		declarations: lower('declarations'),
	};
}

/** What the drift checks read from each source file, before comparing. */
export type DriftSources = {
	/** Buttons that name no key; the baseline decides which fail. */
	buttons: DriftFinding[];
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

	if (twin_app_of(file)) {
		for (const piece of text_pieces(file, text))
			into.texts.push({ ...piece, file });
	}

	if (!vendored_paths.some((prefix) => file.startsWith(prefix))) {
		for (const declared of top_level_names(file, text))
			into.declared.push({ ...declared, file, owner });
	}
}

/** Every drift finding, once all files have been read. */
export function drift_findings(
	sources: DriftSources,
): DriftFinding[] {
	return [
		...sources.buttons,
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
