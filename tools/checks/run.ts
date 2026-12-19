import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as v from 'valibot';
import { inspect_boundaries } from './boundaries.ts';
import {
	drift_baseline_schema,
	drift_checks,
	drift_issues,
	lowered_drift,
	recorded_drift,
	type DriftBaseline,
} from './drift.ts';
import { lowered, type SizeBaseline } from './size.ts';

const path_of = (path: string) =>
	fileURLToPath(new URL(path, import.meta.url));

const root = path_of('../../');

const baseline_file = path_of('./size-baseline.json');

const drift_file = path_of('./drift-baseline.json');

const baseline = v.parse(
	v.record(v.string(), v.number()),
	JSON.parse(readFileSync(baseline_file, 'utf8')),
);

const drift_baseline = v.parse(
	drift_baseline_schema,
	JSON.parse(readFileSync(drift_file, 'utf8')),
);

const { issues, source_count, too_long, drift } = inspect_boundaries(
	root,
	baseline,
);

const write_json = (
	file: string,
	value: SizeBaseline | DriftBaseline,
) => {
	writeFileSync(file, `${JSON.stringify(value, null, '\t')}\n`);
};

const entries = (counts: DriftBaseline) =>
	drift_checks.reduce(
		(total, check) => total + Object.keys(counts[check]).length,
		0,
	);

if (process.argv.includes('--lower-sizes')) {
	const next = lowered(too_long, baseline);

	write_json(baseline_file, next);

	console.log(
		`Size baseline: ${Object.keys(next).length} entries, was ${Object.keys(baseline).length}.`,
	);
} else if (
	process.argv.includes('--lower-drift') ||
	process.argv.includes('--record-drift')
) {
	const next = (
		process.argv.includes('--lower-drift')
			? lowered_drift
			: recorded_drift
	)(drift, drift_baseline);

	write_json(drift_file, next);

	console.log(
		`Drift baseline: ${entries(next)} entries, was ${entries(drift_baseline)}.`,
	);
} else {
	issues.push(...drift_issues(drift, drift_baseline));

	for (const issue of issues) {
		console.error(`${issue.file}:${issue.line}: ${issue.message}`);
	}

	console.log(
		`Boundary checks: ${issues.length} violations in ${source_count} source files.`,
	);

	if (issues.length) process.exitCode = 1;
}
