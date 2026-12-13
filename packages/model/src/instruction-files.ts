import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
	canonical_path,
	folder_chain,
	path_key,
	within_folder,
} from './context-paths.ts';

const candidates = [
	'AGENTS.override.md',
	'AGENTS.md',
	'AGENTS.MD',
	'CLAUDE.md',
	'CLAUDE.MD',
];

function instruction_in(dir: string) {
	for (const name of candidates) {
		const path = join(dir, name);

		try {
			if (statSync(path, { throwIfNoEntry: false })?.isFile())
				return {
					path,
					content: readFileSync(path, 'utf8').replace(/^\uFEFF/, ''),
				};
		} catch {
			// An unreadable candidate does not mask the next one.
		}
	}
}

// A linked worktree nested inside its main checkout can have a second
// copy of the same instructions. Only the identically named file in that
// checkout is shadowed, not instructions from intervening directories.
function main_checkout(dir: string) {
	const marker = join(dir, '.git');

	try {
		if (!statSync(marker).isFile()) return;

		const pointer = readFileSync(marker, 'utf8')
			.trim()
			.match(/^gitdir: (.+)$/);

		if (!pointer) return;
		const git = resolve(dir, pointer[1].trim());

		if (!existsSync(join(git, 'HEAD'))) return;

		const common = readFileSync(
			join(git, 'commondir'),
			'utf8',
		).trim();

		const shared = canonical_path(resolve(git, common));
		const main = dirname(shared);
		const checkout = canonical_path(dir);

		if (
			basename(shared) === '.git' &&
			path_key(main) !== path_key(checkout) &&
			within_folder(main, checkout)
		)
			return main;
	} catch {
		// Ordinary checkouts and submodules have no shared worktree directory.
	}
}

export function instruction_files(
	user: string,
	cwd: string,
	home: string,
	project: boolean,
) {
	const personal = instruction_in(user);
	const files = personal ? [personal] : [];

	if (!project) return files;

	const seen = new Set(
		files.map((file) => path_key(canonical_path(file.path))),
	);

	const inherited = [];
	let found_repo = false;
	let shadowed: string | undefined;

	for (const dir of folder_chain(cwd, home)) {
		const file = instruction_in(dir);

		if (!found_repo && existsSync(join(dir, '.git'))) {
			found_repo = true;
			const main = file && main_checkout(dir);

			if (main) shadowed = path_key(join(main, basename(file.path)));
		}

		if (!file) continue;

		if (
			shadowed &&
			shadowed ===
				path_key(join(canonical_path(dir), basename(file.path)))
		)
			continue;
		const key = path_key(canonical_path(file.path));

		if (seen.has(key)) continue;
		seen.add(key);
		inherited.push(file);
	}

	return files.concat(inherited.reverse());
}
