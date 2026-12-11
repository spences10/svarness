// The agent context of an agent that works in a sandbox, built for where
// it runs. The context is loaded on the user's machine, so its paths are
// host paths; the sandbox's read tool takes only paths inside its root.
// This is the one place that maps them, applied to the loaded context and
// not to the finished prompt:
//
// - a path inside the repository becomes the same path under the root,
//   where the hand-in copied the file;
// - a file outside it (the user's `~/.agents` instructions and skills, an
//   instruction file in a folder above the repository) is copied into
//   `user_folder` under the root, which the sandbox's version control
//   ignores and the hand-back drops, so it never comes back;
// - a file that was not copied is not named: an instruction file keeps
//   its text without a path, a skill is left out;
// - the user's extensions are not mentioned: they are files on the user's
//   machine, out of the sandbox's reach;
// - the role file stays on the user's machine: its text is kept, its path
//   is not given, and the prompt says it cannot be edited from there.
import { createHash } from 'node:crypto';
import type { Skill } from '@earendil-works/pi-coding-agent';
import {
	posix,
	relative,
	isAbsolute,
	join,
	basename,
} from 'node:path';
import { read_role } from './role-file.ts';
import type { AgentContext } from './agent-context.ts';

/** Where a sandbox keeps the user's files that are not in the repository. */
export const user_folder = '.svarness-user';

/**
 * Where the repository is on this machine and in the sandbox, and, once
 * the user's files were copied in, which of them arrived (their paths
 * under the root). Absent `copied`: every file outside the repository is
 * named, as when planning the copy.
 */
export type BoxPlace = {
	repo: string;
	root: string;
	copied?: ReadonlySet<string>;
};

/**
 * A file or folder to copy into the sandbox, by its path under the root.
 * `main` is the file the prompt names (a skill folder's SKILL.md), so a
 * copy counts as arrived only if that file did; `label` is what the
 * user's note calls it.
 */
export type BoxCopy = {
	from: string;
	to: string;
	main: string;
	label: string;
	skill?: boolean;
};

const inside = (parent: string, path: string) => {
	const rel = relative(parent, path);

	return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** A sandboxed agent's context, and the files it needs copied in. */
export type BoxContext = { context: AgentContext; copies: BoxCopy[] };

// What stays on the user's machine, out of the sandbox's reach: the role
// file (its text is kept, its path is not) and the user's extensions.
const host_only = (context: AgentContext): Partial<AgentContext> => ({
	role_file: undefined,
	role: context.role_file ? read_role(context.role_file) : undefined,
	role_remote: !!context.role_file,
	extensions: undefined,
});

/**
 * The context the sandboxed agent is given, and the files outside the
 * repository it names, which the sandbox needs copied in.
 */
export function box_context(
	context: AgentContext,
	place: BoxPlace,
): BoxContext {
	const copies: BoxCopy[] = [];
	const user = join(context.home, '.agents');

	const in_box = (relative_path: string) =>
		posix.join(place.root, relative_path);

	const arrived = (main: string) => place.copied?.has(main) ?? true;

	// `~/…` for what is under the user's home.
	const shown = (path: string) =>
		inside(context.home, path)
			? join('~', relative(context.home, path))
			: path;

	const files = context.files.map((file) => {
		if (inside(place.repo, file.path))
			return {
				...file,
				path: in_box(relative(place.repo, file.path)),
			};

		// Keyed by the host path, not by a count, so the key stays the
		// same when another instruction file appears or goes.
		const to = inside(user, file.path)
			? posix.join(user_folder, relative(user, file.path))
			: posix.join(
					user_folder,
					'parents',
					createHash('sha256')
						.update(file.path)
						.digest('hex')
						.slice(0, 12),
					basename(file.path),
				);

		copies.push({
			from: file.path,
			to,
			main: to,
			label: shown(file.path),
		});

		return { ...file, path: arrived(to) ? in_box(to) : '' };
	});

	const skills = context.skills.flatMap((skill): Skill[] => {
		if (inside(place.repo, skill.filePath))
			return [
				{
					...skill,
					filePath: in_box(relative(place.repo, skill.filePath)),
					baseDir: in_box(relative(place.repo, skill.baseDir)),
				},
			];

		// A skill folder goes in whole, as it may name files beside it; a
		// loose Markdown file in the skills folder goes in alone.
		const folder = basename(skill.filePath) === 'SKILL.md';
		const dir = posix.join(user_folder, 'skills', skill.name);

		const main = posix.join(
			dir,
			folder ? 'SKILL.md' : basename(skill.filePath),
		);

		copies.push({
			from: folder ? skill.baseDir : skill.filePath,
			to: folder ? dir : main,
			main,
			label: skill.name,
			skill: true,
		});

		return arrived(main)
			? [{ ...skill, filePath: in_box(main), baseDir: in_box(dir) }]
			: [];
	});

	return {
		copies,
		context: {
			...context,
			files,
			skills,
			// The warnings name host paths, and the model is not given them.
			warnings: [],
			cwd: place.root,
			home: place.root,
			...host_only(context),
		},
	};
}
