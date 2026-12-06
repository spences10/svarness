import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as v from 'valibot';
import { inspect_boundaries } from './boundaries.ts';
import { lowered } from './size.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

const baseline_file = fileURLToPath(
	new URL('./size-baseline.json', import.meta.url),
);

const baseline = v.parse(
	v.record(v.string(), v.number()),
	JSON.parse(readFileSync(baseline_file, 'utf8')),
);

const { issues, source_count, too_long } = inspect_boundaries(
	root,
	baseline,
);

if (process.argv.includes('--lower-sizes')) {
	const next = lowered(too_long, baseline);

	writeFileSync(
		baseline_file,
		`${JSON.stringify(next, null, '\t')}\n`,
	);

	console.log(
		`Size baseline: ${Object.keys(next).length} entries, was ${Object.keys(baseline).length}.`,
	);
} else {
	for (const issue of issues) {
		console.error(`${issue.file}:${issue.line}: ${issue.message}`);
	}

	console.log(
		`Boundary checks: ${issues.length} violations in ${source_count} source files.`,
	);

	if (issues.length) process.exitCode = 1;
}
