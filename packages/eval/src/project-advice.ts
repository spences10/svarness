import { has_control, read_bytes } from '@svarness/local';
import { constants, open, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import {
	observed_pick,
	per_pass,
	results_schema,
	summarize_runs,
	type ModelSummary,
	type Results,
	type RunRecord,
} from './results.ts';
import { skill_label } from './skill.ts';

export const project_results = (workspace: string) =>
	join(workspace, '.svarness', 'eval-results');

const saved_results = v.pipe(
	v.string(),
	v.parseJson(),
	results_schema,
);

const timestamp = v.pipe(v.string(), v.isoTimestamp());

async function read_comparison(path: string) {
	await using file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);

	const stat = await file.stat();

	if (!stat.isFile() || stat.size > read_bytes) return;

	// Bound the read even if a writer extends the results.
	const bytes = Buffer.alloc(stat.size + 1);
	const { bytesRead: size } = await file.read(bytes);

	if (size !== stat.size) return;

	const parsed = v.safeParse(
		saved_results,
		bytes.toString('utf8', 0, size),
	);

	if (parsed.success) return parsed.output;
}

const label = (value: string) =>
	value.trim() !== '' && !has_control(value);

const valid_fingerprint = (item: Results['skill']) =>
	!item || (label(item.name) && label(item.sha256));

function valid_outcome(run: RunRecord) {
	return (
		run.checks.length > 0 &&
		run.passed === run.checks.every((c) => c.passed) &&
		run.checks.every((c) => c.passed === (c.exit_code === 0)) &&
		Number.isFinite(run.cost_usd) &&
		run.cost_usd >= 0 &&
		Number.isFinite(run.duration_ms) &&
		run.duration_ms >= 0
	);
}

// One row per model × case × attempt. With unique, in-range slots,
// the expected total proves every setup ran every trial exactly once.
function matched_cases(results: Results) {
	const { models, attempts, runs, strategies = [] } = results;
	const setups = new Set(models);

	if (
		setups.size < 2 ||
		setups.size !== models.length ||
		!models.every(label) ||
		!Number.isSafeInteger(attempts) ||
		attempts < 1 ||
		!runs.length ||
		!valid_fingerprint(results.skill) ||
		(results.thinking && !label(results.thinking)) ||
		new Set(strategies.map((s) => s.name)).size !==
			strategies.length ||
		strategies.some(
			(s) =>
				!setups.has(s.name) ||
				!valid_fingerprint(s) ||
				!valid_fingerprint(s.skill),
		)
	)
		return;

	const checks = new Map<string, string>();
	const seen = new Set<string>();

	for (const run of runs) {
		const slot = JSON.stringify([run.model, run.case, run.attempt]);
		const names = run.checks.map((check) => check.name).sort();
		const signature = JSON.stringify(names);

		if (
			!setups.has(run.model) ||
			!label(run.case) ||
			!Number.isInteger(run.attempt) ||
			run.attempt < 1 ||
			run.attempt > attempts ||
			seen.has(slot) ||
			new Set(names).size !== names.length ||
			(checks.has(run.case) && checks.get(run.case) !== signature) ||
			!valid_outcome(run)
		)
			return;

		checks.set(run.case, signature);
		seen.add(slot);
	}

	if (seen.size === setups.size * checks.size * attempts)
		return [...checks.keys()];
}

function setup_line(row: ModelSummary, results: Results) {
	const strategy = results.strategies?.find(
		(s) => s.name === row.model,
	);

	const setup = strategy
		? `Strategy ${skill_label(strategy)} · ${skill_label(strategy.skill)}`
		: `Model ${row.model}`;

	const passed = Math.round(row.runs * row.all_pass_rate);
	const errors = row.errors ? ` · errors: ${row.errors}` : '';
	const time = (row.mean_duration_ms / 1000).toFixed(1);

	return `${setup}: ${passed}/${row.runs} passed${errors} · ${per_pass(row)}/pass · ${time}s/run`;
}

type SavedComparison = {
	time: number;
	file: string;
	results: Results;
	cases: string[];
};

function comparison_lines({
	results,
	cases,
	file,
	time,
}: SavedComparison) {
	const { attempts, skill, thinking, strategies } = results;

	const date = new Date(time)
		.toISOString()
		.slice(0, 16)
		.replace('T', ' ');

	const rows = summarize_runs(results.runs);
	const { text, choice } = observed_pick(rows);
	const shown = rows.slice(0, 4);

	if (choice && !shown.includes(choice))
		shown[shown.length - 1] = choice;

	const extra = cases.length > 4 ? ` +${cases.length - 4}` : '';

	const trials =
		attempts === 1 ? '1 attempt' : `${attempts} attempts`;

	const lines = [
		`Project evals · ${date} UTC · ${file}`,
		`Cases: ${cases.slice(0, 4).join(', ')}${extra} · ${trials} per case per setup`,
	];

	if (!strategies?.length || skill)
		lines.push(`Skill: ${skill_label(skill)}`);

	if (thinking) lines.push(`Default thinking: ${thinking}`);
	lines.push(...shown.map((row) => setup_line(row, results)));

	if (rows.length > shown.length)
		lines.push(`+${rows.length - shown.length} other setups`);
	lines.push(text);

	if (attempts === 1)
		lines.push(
			'One attempt per case. Repeat before relying on this result.',
		);

	return lines.join('\n');
}

/** Use one complete comparison, never a pool of trials from different files. */
export async function project_advice(
	workspace: string,
	case_name?: string,
): Promise<string> {
	const scope =
		case_name && label(case_name) ? ` for ${case_name}` : '';

	const missing = `Project evals · No matching comparison${scope}.`;
	const dir = project_results(await realpath(workspace));

	if ((await realpath(dir).catch(() => undefined)) !== dir)
		return missing;

	const entries = await readdir(dir, { withFileTypes: true });
	let latest: SavedComparison | undefined;
	const available = new Set<string>();

	for (const entry of entries) {
		const file = entry.name;

		if (!entry.isFile() || !file.endsWith('.json') || !label(file))
			continue;

		const results = await read_comparison(join(dir, file)).catch(
			() => undefined,
		);

		if (!results || !v.is(timestamp, results.started_at)) continue;
		const time = Date.parse(results.started_at);

		if (!Number.isFinite(time)) continue;
		const cases = matched_cases(results);

		if (!cases) continue;

		for (const name of cases) available.add(name);

		if (latest && time < latest.time) continue;

		if (latest?.time === time && file <= latest.file) continue;

		if (case_name !== undefined) {
			if (!cases.includes(case_name)) continue;
			results.runs = results.runs.filter(
				(run) => run.case === case_name,
			);
		}

		latest = {
			time,
			file,
			results,
			cases: case_name ? [case_name] : cases,
		};
	}

	const text = latest ? comparison_lines(latest) : missing;

	if (case_name && latest) return text;

	for (const name of latest?.cases.slice(0, 4) ?? [])
		available.delete(name);

	if (!available.size) return text;

	return `${text}\nOther case IDs: ${[...available].sort().slice(0, 12).join(', ')}`;
}
