import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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
import {
	extension_package,
	mixed_changes,
	mixed_review,
} from './files.ts';
import { lowered, type SizeBaseline } from './size.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

const baseline_file = fileURLToPath(
	new URL('./size-baseline.json', import.meta.url),
);

const drift_file = fileURLToPath(
	new URL('./drift-baseline.json', import.meta.url),
);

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

function flag_mixed_changes() {
	if (
		!existsSync(fileURLToPath(new URL('../../.git', import.meta.url)))
	)
		return;
	const base = process.env.SVARNESS_REVIEW_BASE || 'HEAD';

	const paths = (args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split(
			'\0',
		);

	const changed = [
		...paths([
			'diff',
			'--name-only',
			'--no-renames',
			'-z',
			base,
			'--',
		]),
		...paths(['ls-files', '--others', '--exclude-standard', '-z']),
	];

	if (mixed_changes(changed))
		issues.push({
			file: changed.find(extension_package)!,
			line: 1,
			message: mixed_review,
		});
}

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
} else if (process.argv.includes('--lower-drift')) {
	const next = lowered_drift(drift, drift_baseline);

	write_json(drift_file, next);

	console.log(
		`Drift baseline: ${entries(next)} entries, was ${entries(drift_baseline)}.`,
	);
} else if (process.argv.includes('--record-drift')) {
	const next = recorded_drift(drift, drift_baseline);

	write_json(drift_file, next);

	console.log(
		`Drift baseline: ${entries(next)} entries, was ${entries(drift_baseline)}.`,
	);
} else {
	flag_mixed_changes();
	issues.push(...drift_issues(drift, drift_baseline));

	for (const issue of issues) {
		console.error(`${issue.file}:${issue.line}: ${issue.message}`);
	}

	console.log(
		`Boundary checks: ${issues.length} violations in ${source_count} source files.`,
	);

	if (issues.length) process.exitCode = 1;
}
