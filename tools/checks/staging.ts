import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as v from 'valibot';

const entry = v.variant('kind', [
	v.object({ kind: v.literal('tag-only') }),
	v.object({
		kind: v.literal('publish'),
		name: v.string(),
		version: v.string(),
		access: v.literal('public'),
		tag: v.string(),
	}),
]);

const plan = v.object({
	version: v.literal(1),
	plan: v.array(v.array(entry)),
});

// The plan comes from Changesets, not the set of changed directories.
// A partial retry must not silently add another pending package.
export function select_releases(json: string, requested: string) {
	const available = new Map<string, string>();

	for (const group of v.parse(plan, JSON.parse(json)).plan) {
		for (const item of group) {
			if (item.kind === 'publish')
				available.set(`${item.name}@${item.version}`, item.tag);
		}
	}

	if (!requested.trim()) return available;
	const selected = new Map<string, string>();

	for (const spec of requested.trim().split(/\s+/)) {
		const tag = available.get(spec);
		assert(tag, `Not in the Changesets publish plan: ${spec}`);
		selected.set(spec, tag);
	}

	return selected;
}

const receipt = v.object({ id: v.string(), integrity: v.string() });

export function check_rehearsal(
	json: string,
	spec: string,
	integrity: string,
) {
	const results = v.parse(
		v.record(v.string(), receipt),
		JSON.parse(json),
	);

	assert.deepEqual(
		Object.values(results),
		[{ id: spec, integrity }],
		'npm dry run did not match the inspected archive',
	);
}

if (import.meta.main) {
	const [source, output, requested = ''] = process.argv.slice(2);
	assert(
		source && output,
		'Expected a Changesets plan and a new output directory',
	);

	const selected = select_releases(
		readFileSync(source, 'utf8'),
		requested,
	);

	const { build_inventories } =
		await import('../../scripts/release-inventory.ts');

	const destination = resolve(output);

	const archives = await build_inventories(
		destination,
		new Set(selected.keys()),
	);

	const releases = [];

	for (const { name, version, archive, integrity } of archives) {
		const spec = `${name}@${version}`;
		const tag = selected.get(spec);
		assert(tag, `Unexpected archive: ${spec}`);

		const result = execFileSync(
			'npm',
			[
				'stage',
				'publish',
				join(destination, archive),
				'--dry-run',
				'--ignore-scripts',
				'--provenance',
				'--access=public',
				`--tag=${tag}`,
				'--json',
			],
			{ cwd: destination, encoding: 'utf8' },
		);

		check_rehearsal(result, spec, integrity);
		console.log(`Dry run: ${spec} (${tag}) ${integrity}`);
		releases.push({ spec, tag, archive, integrity });
		selected.delete(spec);
	}

	assert.equal(
		selected.size,
		0,
		`Missing archives: ${[...selected.keys()].join(', ')}`,
	);

	if (!releases.length)
		console.log('No unpublished versions in the Changesets plan.');
	writeFileSync(
		join(destination, 'stage-plan.json'),
		JSON.stringify(releases, null, 2) + '\n',
	);
}
