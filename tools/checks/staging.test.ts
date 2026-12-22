import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { parse } from 'yaml';
import { check_rehearsal, select_releases } from './staging.ts';

const cli = {
	kind: 'publish',
	name: 'svarness',
	version: '1.0.0',
	access: 'public',
	tag: 'latest',
};

const extension = {
	...cli,
	name: '@svarness/talk',
	version: '0.3.0-beta.1',
	tag: 'beta',
};

const plan = JSON.stringify({
	version: 1,
	plan: [
		[cli, { kind: 'tag-only', name: 'other', version: '1.0.0' }],
		[extension],
	],
});

test('rehearse all publishable versions or select an exact subset with its dist-tag', () => {
	const spec = '@svarness/talk@0.3.0-beta.1';
	expect([...select_releases(plan, '')]).toEqual([
		['svarness@1.0.0', 'latest'],
		[spec, 'beta'],
	]);
	expect([...select_releases(plan, `${spec} ${spec}`)]).toEqual([
		[spec, 'beta'],
	]);
	expect(() =>
		select_releases(plan, `${spec} svarness@0.1.0`),
	).toThrow('Not in the Changesets publish plan');
	expect(select_releases('{"version":1,"plan":[]}', '').size).toBe(0);
});

test('dry run must describe the same package and bytes', () => {
	const spec = 'svarness@1.0.0';

	const receipt = JSON.stringify({
		svarness: { id: spec, integrity: 'sha512-example', files: [] },
	});

	expect(() =>
		check_rehearsal(receipt, spec, 'sha512-example'),
	).not.toThrow();
	expect(() => check_rehearsal(receipt, spec, 'changed')).toThrow();
	expect(() =>
		check_rehearsal(receipt, 'other@1.0.0', 'sha512-example'),
	).toThrow();
});

test('the isolated job passes only intact archives to npm stage, never direct publish', () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'stage-test-'));
	const archive = '@svarness-talk-0.3.0-beta.1.tgz';
	const file = join(dir.path, 'release', archive);
	mkdirSync(join(dir.path, 'release'));
	writeFileSync(file, 'fixture');

	const integrity =
		'sha512-' +
		createHash('sha512').update('fixture').digest('base64');

	const workflow = parse(
		readFileSync(
			new URL('../../.github/workflows/stage.yml', import.meta.url),
			'utf8',
		),
	);

	const run = workflow.jobs.stage.steps.at(-1).run;

	const submit = () =>
		execFileSync(
			'bash',
			[
				'-eo',
				'pipefail',
				'-c',
				`npm() { printf '%s\\n' "$@"; }\n${run}`,
			],
			{
				env: {
					PATH: process.env.PATH,
					RUNNER_TEMP: dir.path,
					ARCHIVE: archive,
					INTEGRITY: integrity,
					TAG: 'beta',
				},
				encoding: 'utf8',
			},
		);

	expect(submit().trim().split('\n')).toEqual([
		'stage',
		'publish',
		file,
		'--ignore-scripts',
		'--access=public',
		'--provenance',
		'--tag=beta',
	]);
	writeFileSync(file, 'changed');
	expect(submit).toThrow();
});
