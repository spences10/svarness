// Which commands may skip review when Shell review is Always review: a
// plain command (no shell syntax) that starts with an allowlist entry and
// names no path outside the workspace or on the secrets denylist.
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	inside,
	policy_review_reason,
	type Guardrails,
} from './guardrails.ts';

// Each entry is the first words of a command: `git status` allows
// `git status --short`, not `git stash`.
export const default_shell_allowlist: readonly string[] = [
	'git status',
	'git diff',
	'git log',
	'git show',
	'ls',
	'pwd',
];

// Letters, digits, spaces and the punctuation bash leaves alone. No
// quotes, globs, variables, redirects, pipes, separators or newlines.
const plain = /^[\w ./:=@%+,^~-]+$/;

// Options that write files or run configured programs.
const unsafe_option = /^--(output|ext-diff|textconv|exec)/;

// The real path when it exists, so a symlink cannot point outside.
const real = (path: string) => {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
};

function safe_path(
	piece: string,
	root: string,
	guardrails: Guardrails,
) {
	if (!piece || piece.startsWith('-')) return true;

	// `~` expands at the start of a word or after `=` and `:`.
	if (piece.startsWith('~')) return false;

	return [resolve(root, piece)]
		.flatMap((p) => [p, real(p)])
		.every(
			(path) => inside(path, root) && !guardrails.denied(path, root),
		);
}

export function allowlisted(
	command: string,
	allowlist: readonly string[],
	root: string,
	guardrails: Guardrails,
) {
	const text = command.trim();

	if (!plain.test(text)) return false;
	const words = text.split(/ +/);

	const listed = allowlist.some((entry) => {
		const prefix = entry.trim().split(/ +/);

		return (
			prefix[0] !== '' &&
			prefix.length <= words.length &&
			prefix.every((word, i) => words[i] === word)
		);
	});

	return (
		listed &&
		words.every(
			(word) =>
				!unsafe_option.test(word) &&
				word
					.split(/[=:]/)
					.every((piece) => safe_path(piece, root, guardrails)),
		)
	);
}

// A command that names a guardrails policy file (guardrails.json, or the
// project's .svarness folder) is reviewed in every edit mode: the policy
// is the user's. This is text matching: a command that builds the path
// or runs a script that writes the file is not seen.
const policy_path =
	/guardrails\.json|(^|[\s/'"=:])\.svarness([\s/'"]|$)/;

export const policy_command = (command: string) =>
	policy_path.test(command) ? policy_review_reason : undefined;
