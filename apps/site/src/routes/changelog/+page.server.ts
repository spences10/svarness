import { execFileSync } from 'node:child_process';
import source from '$repo/apps/terminal/CHANGELOG.md?raw';
import type { PageServerLoad } from './$types';
import { release_notes } from './changelog.server.ts';

function release_tags() {
	try {
		return execFileSync(
			'git',
			[
				'for-each-ref',
				'--format=%(refname:strip=2) %(taggerdate:short)',
				'refs/tags/svarness@*',
			],
			{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
		);
	} catch {
		return '';
	}
}

export const load: PageServerLoad = () => ({
	releases: release_notes(source, release_tags()),
});
