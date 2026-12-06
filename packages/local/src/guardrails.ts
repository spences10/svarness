// The safety rules for the model's file tools. Edit this module, or pass
// another Guardrails to create_workspace_tools, to change them.
//
// 1. Reads and listings: any path, except the secrets denylist.
// 2. Writes inside the workspace: follow the edit mode (auto or ask).
// 3. Writes outside the workspace: always reviewed, even in auto mode.
// 4. Denylisted paths are never read, listed or written.
//
// Callers pass absolute, normalized paths: the lexical path the model asked
// for and the real path after symlinks. Both must pass.

import { relative } from 'node:path';

export type Guardrails = {
	// True if the model may not read, list or write `path`. `root` is the
	// real workspace root.
	denied(path: string, root: string): boolean;
	// True if a write to the real path `path` needs the user's review
	// whatever the edit mode.
	always_review(path: string, root: string): boolean;
};

// Each entry matches one path component, or consecutive components when it
// contains `/`. A leading `/` anchors it at the filesystem root. `*` matches
// any characters and `?` one. Matching ignores case, and a name also matches
// when followed by `.`, `~`, `_` or `-` and more: `.env` covers `.env.local`,
// `id_rsa` covers `id_rsa.pub`, `*.pem` covers `key.pem.bak`.
export const DEFAULT_DENYLIST: readonly string[] = [
	// Version control internals and credential stores
	'.git',
	'.git-credentials',
	'.ssh',
	'.gnupg',
	'.password-store',
	'keyrings',
	// Cloud and container credentials
	'.aws',
	'.azure',
	'gcloud',
	'.kube',
	'kubeconfig',
	'.docker',
	'.config/gh',
	'.terraform.d',
	'*.tfstate',
	'.vault-token',
	// Environment and package-manager tokens
	'.env',
	'.envrc',
	'.direnv',
	'*.env',
	'.npmrc',
	'.pypirc',
	'.netrc',
	'netrc',
	'_netrc',
	'.pgpass',
	'.my.cnf',
	'.htpasswd',
	'auth.json',
	'credential',
	'credentials',
	'.secret',
	'.secrets',
	'secret',
	'secrets',
	// Private keys and keystores
	'id_rsa',
	'id_dsa',
	'id_ecdsa',
	'id_ed25519',
	'*.key',
	'*.keytab',
	'*.pem',
	'*.ppk',
	'*.p8',
	'*.pfx',
	'*.p12',
	'*.jks',
	'*.keystore',
	'*.kdbx',
	// Shell history and browser profiles
	'.*_history',
	'.mozilla',
	'.config/google-chrome',
	'.config/chromium',
	// Process environments (API keys) and devices
	'/proc',
	'/dev',
];

// Split a user setting into entries: commas or newlines separate them.
export function parse_denylist(text: string): string[] {
	return text
		.split(/[,\n]/)
		.map((entry) => entry.trim())
		.filter(Boolean);
}

// The defaults plus `deny`. An entry starting with `!` removes an entry
// added before it, so `!.git` lets the model read `.git`.
export function denylist(deny: readonly string[] = []) {
	const entries = new Set<string>(DEFAULT_DENYLIST);
	for (const entry of deny) {
		if (entry.startsWith('!')) entries.delete(entry.slice(1).trim());
		else entries.add(entry);
	}
	return [...entries];
}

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
							.replaceAll('*', '.*')
							.replaceAll('?', '.') +
						'(?:[.~_-].*)?$',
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

export function create_guardrails(
	options: { deny?: readonly string[] } = {},
): Guardrails {
	const patterns = denylist(options.deny)
		.map(compile)
		.filter((p) => p !== undefined);
	return {
		denied(path, root) {
			const parts = path
				.split('/')
				.filter(Boolean)
				.map((p) => p.normalize('NFC'));
			// Inside the workspace, the folders above it were the user's choice:
			// a match must include at least one component below the root.
			const first = inside(path, root)
				? root.split('/').filter(Boolean).length
				: 0;
			return patterns.some(({ anchored, segments }) => {
				const n = segments.length;
				const starts = anchored
					? [0]
					: Array.from(
							{ length: parts.length - n + 1 },
							(_, i) => i,
						).filter((i) => i + n > first);
				return starts.some((start) =>
					segments.every((re, i) => {
						const part = parts[start + i];
						return part !== undefined && re.test(part);
					}),
				);
			});
		},
		always_review(path, root) {
			return !inside(path, root);
		},
	};
}

export const default_guardrails = create_guardrails();
