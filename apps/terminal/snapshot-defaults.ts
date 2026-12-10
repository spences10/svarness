// Compares the current defaults with tools/checks/defaults-snapshot.json
// and fails on any difference; `--update` records the current values.
// The snapshot holds values only, so a changed default is a visible line
// in the pull request's diff for the reviewer.
import {
	current_defaults,
	default_changes,
	type Defaults,
} from '@svarness/app/defaults';
import { readFileSync, writeFileSync } from 'node:fs';

const snapshot = new URL(
	'../../tools/checks/defaults-snapshot.json',
	import.meta.url,
);

const current = current_defaults();

if (process.argv.includes('--update')) {
	writeFileSync(snapshot, `${JSON.stringify(current, null, '\t')}\n`);
	console.log('Defaults snapshot updated.');
} else {
	// Written by --update above, from the same type.
	const recorded: Defaults = JSON.parse(
		readFileSync(snapshot, 'utf8'),
	);

	const changes = default_changes(recorded, current);

	if (changes.length) {
		console.error(
			[
				'Defaults differ from tools/checks/defaults-snapshot.json:',
				...changes,
				'Run `pnpm run check:defaults:update` and commit the snapshot, so the change shows in the pull request.',
			].join('\n'),
		);
		process.exitCode = 1;
	} else {
		console.log('Defaults match the snapshot.');
	}
}
