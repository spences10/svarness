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
//   `user_folder` under the root, which the sandbox's git ignores, so it
//   never shows in the agent's diff or commits;
// - the role file stays on the user's machine: its text is kept, its path
//   is not given, and the prompt says it cannot be edited from there.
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

/** Where the repository is on this machine and in the sandbox. */
export type BoxPlace = { repo: string; root: string };

/** A file or folder to copy into the sandbox, by its path under the root. */
export type BoxCopy = { from: string; to: string };

const inside = (parent: string, path: string) => {
	const rel = relative(parent, path);

	return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** A sandboxed agent's context, and the files it needs copied in. */
export type BoxContext = { context: AgentContext; copies: BoxCopy[] };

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
	let parents = 0;

	const in_box = (relative_path: string) =>
		posix.join(place.root, relative_path);

	// Where a host path is in the box: where the hand-in put it, or where
	// it is copied to.
	const where = (host: string, copy_to: () => string) => {
		if (inside(place.repo, host))
			return in_box(relative(place.repo, host));
		const to = copy_to();

		copies.push({ from: host, to });

		return in_box(to);
	};

	const files = context.files.map((file) => ({
		...file,
		path: where(file.path, () =>
			inside(user, file.path)
				? posix.join(user_folder, relative(user, file.path))
				: posix.join(
						user_folder,
						'parents',
						String(parents++),
						basename(file.path),
					),
		),
	}));

	const skills = context.skills.map((skill): Skill => {
		if (inside(place.repo, skill.filePath))
			return {
				...skill,
				filePath: in_box(relative(place.repo, skill.filePath)),
				baseDir: in_box(relative(place.repo, skill.baseDir)),
			};

		// A skill folder goes in whole, as it may name files beside it; a
		// loose Markdown file in the skills folder goes in alone.
		const folder = basename(skill.filePath) === 'SKILL.md';
		const dir = posix.join(user_folder, 'skills', skill.name);

		const to = folder
			? dir
			: posix.join(dir, basename(skill.filePath));

		copies.push({
			from: folder ? skill.baseDir : skill.filePath,
			to,
		});

		return {
			...skill,
			filePath: in_box(folder ? posix.join(dir, 'SKILL.md') : to),
			baseDir: in_box(dir),
		};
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
			role_file: undefined,
			role: context.role_file
				? read_role(context.role_file)
				: undefined,
			role_remote: !!context.role_file,
		},
	};
}
