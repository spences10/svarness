import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { extension_directories, extension_package } from './files.ts';

const standalone = new Set([
	'AGENTS.md',
	'.changeset/README.md',
	'apps/reels/README.md',
	'apps/site/README.md',
	'security/activity.md',
	'security/data-flows.md',
	'security/inventory.md',
	'security/local-data.md',
	'security/pilot.md',
	'security/response.md',
	'security/threat-model.md',
]);

function changed_files(base: string | undefined) {
	if (!base) return [];

	try {
		// Include the old path of moves, even outside a sparse checkout.
		return execFileSync(
			'git',
			[
				'diff',
				'--name-only',
				'--no-renames',
				'-z',
				base,
				'HEAD',
				'--',
			],
			{ encoding: 'utf8' },
		)
			.split('\0')
			.filter(Boolean);
	} catch {
		console.warn('Cannot compare revisions; running full CI.');

		return [];
	}
}

export function ci_plan(
	files: string[],
	packages: string[],
	pre_merge: boolean,
) {
	const changes = files.filter(
		(file) =>
			!standalone.has(file) &&
			!/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(file),
	);

	if (files.length && !changes.length)
		return { tasks: ['format'], pack: false, extensions: [] };

	const selected = new Set<string>();
	let site = false;
	let apps = false;
	let shared = false;

	for (const file of changes) {
		const owner = extension_package(file);

		if (owner && packages.includes(owner)) {
			selected.add(owner);

			// The website builds preview cards from extension manifests.
			if (file === `${owner}/package.json`) site = true;
		} else if (file.startsWith('apps/site/')) site = true;
		else if (
			file.startsWith('apps/web/src/') ||
			file.startsWith('apps/terminal/src/')
		)
			apps = true;
		else if (
			file !== 'extensions/README.md' &&
			!/^\.changeset\/[^/]+\.md$/.test(file)
		)
			shared = true;
	}

	const full =
		pre_merge || shared || !(site || apps || selected.size);

	const host = full || apps;
	const tasks = ['checks'];

	if (full) tasks.push('1/2', '2/2');
	else if (apps) tasks.push('apps');

	if (host) tasks.push('browser');

	if (site) tasks.push('site');

	return {
		tasks,
		pack: host || selected.size > 0,
		extensions: host ? packages : [...selected].sort(),
	};
}

if (import.meta.main) {
	const plan = ci_plan(
		changed_files(process.env.BASE),
		extension_directories(process.cwd()).sort(),
		process.env.PRE_MERGE === 'true',
	);

	console.log(plan);
	appendFileSync(
		process.env.GITHUB_OUTPUT!,
		`plan=${JSON.stringify(plan)}\n`,
	);
}
