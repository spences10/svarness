// The safety rules for the model's file tools. The lists come from the
// policy files (policy.ts); this module only matches paths against them.
//
// 1. Reads and listings: any path, except the secrets denylist.
// 2. Writes inside the workspace: follow the edit mode (auto or ask).
// 3. Writes outside the workspace: always reviewed, even in auto mode,
//    unless the policy turns that off (review_outside: false).
// 4. Denylisted paths are never read, listed or written. Names on the
//    allow list (.env.example and friends) never match.
// 5. Hard-linked files (a second name can point at a secret) are refused,
//    except reads inside the hard_link_reads folders (node_modules, where
//    package managers hard-link from their store). Writes never go
//    through a hard link.
//
// Callers pass absolute, normalized paths: the lexical path the model asked
// for and the real path after symlinks. Both must pass.

import { relative } from 'node:path';

export type Guardrails = {
	// True if the model may not read, list or write `path`. The whole path
	// counts, the folders above the workspace included. `root` is the real
	// workspace root.
	denied(path: string, root: string): boolean;
	// True if a write to the real path `path` needs the user's review
	// whatever the edit mode.
	always_review(path: string, root: string): boolean;
	// True if `path` is a guardrails policy file, user or project: the
	// model changes those only when the user asks, so every write to one
	// is reviewed (always_review is true for it).
	policy_file(path: string): boolean;
	// True if a file with more than one hard link may be read at `path`.
	// Called with the lexical and the real path; both must pass.
	read_hard_link(path: string): boolean;
};

// Split a user setting into entries: commas or newlines separate them.
export function parse_denylist(text: string): string[] {
	return text
		.split(/[,\n]/)
		.map((entry) => entry.trim())
		.filter(Boolean);
}

// The lists a Guardrails is built from, after the policy files are merged
// (policy.ts). Denylist entries are globs for one path component, or for
// consecutive components when they contain `/`. A leading `/` anchors one
// at the filesystem root. `*` matches any characters (`/` excluded) and
// `?` one. Matching ignores case. There is no implicit suffix: `secrets`
// denies a folder or file named exactly `secrets`, not `secrets.ts`.
export type GuardrailsLists = {
	deny: readonly string[];
	// Names never denied, whatever entry matches them.
	allow: readonly string[];
	// Writes outside the workspace are reviewed in every edit mode.
	review_outside: boolean;
	// Folder names where a file with several hard links may be read.
	hard_link_reads: readonly string[];
};

type Pattern = { anchored: boolean; segments: RegExp[] };

function compile(entry: string): Pattern | undefined {
	const segments = entry.split('/').filter((s) => s && s !== '.');

	if (!segments.length || segments.includes('..')) return;

	return {
		anchored: entry.startsWith('/'),
		segments: segments.map(
			(segment) =>
				new RegExp(
					'^' +
						segment
							.normalize('NFC')
							.replace(/[\\^$.|+()[\]{}]/g, '\\$&')
							.replaceAll('*', '[^/]*')
							.replaceAll('?', '[^/]') +
						'$',
					'isu',
				),
		),
	};
}

export function inside(path: string, root: string) {
	const rel = relative(root, path);

	return (
		rel === '' ||
		(rel !== '..' && !rel.startsWith('../') && !rel.startsWith('/'))
	);
}

export function guardrails_from(lists: GuardrailsLists): Guardrails {
	const patterns = lists.deny
		.map(compile)
		.filter((p) => p !== undefined);

	const allowed = new Set(
		lists.allow.map((name) => name.normalize('NFC').toLowerCase()),
	);

	return {
		denied(path) {
			const parts = path
				.split('/')
				.filter(Boolean)
				.map((p) => p.normalize('NFC'));

			return patterns.some(({ anchored, segments }) => {
				const n = segments.length;

				const starts = anchored
					? [0]
					: Array.from({ length: parts.length - n + 1 }, (_, i) => i);

				return starts.some((start) =>
					segments.every((re, i) => {
						const part = parts[start + i];

						return (
							part !== undefined &&
							!allowed.has(part.toLowerCase()) &&
							re.test(part)
						);
					}),
				);
			});
		},
		always_review(path, root) {
			return lists.review_outside && !inside(path, root);
		},
		policy_file: () => false,
		read_hard_link(path) {
			const parts = path.split('/');

			return lists.hard_link_reads.some((name) =>
				parts.includes(name),
			);
		},
	};
}

// Shown in the review panel for a write to a policy file.
export const policy_review_reason =
	'Policy files change only when you ask';

// What the writer reports for a write to `path`: whether it is reviewed
// in every edit mode, and why when it is a policy file.
export const review_of = (
	guardrails: Guardrails,
	path: string,
	root: string,
) => ({
	review: guardrails.always_review(path, root),
	...(guardrails.policy_file(path) && {
		reason: policy_review_reason,
	}),
});
