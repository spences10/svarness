// The safety rules for the model's file tools. Edit this module, or pass
// another Guardrails to create_workspace_tools, to change them.
//
// 1. Reads and listings: any path, except the secrets denylist.
// 2. Writes inside the workspace: follow the edit mode (auto or ask).
// 3. Writes outside the workspace: always reviewed, even in auto mode,
//    unless the user turns that off (review_outside: false).
// 4. Denylisted paths are never read, listed or written. Entries are
//    exact globs per path component (see DEFAULT_DENYLIST); names on
//    DEFAULT_ALLOWLIST (.env.example and friends) never match.
// 5. Hard-linked files (a second name can point at a secret) are refused,
//    except reads inside node_modules, where package managers hard-link
//    from their store. Writes never go through a hard link.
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
	// True if a file with more than one hard link may be read at `path`.
	// Called with the lexical and the real path; both must pass.
	read_hard_link(path: string): boolean;
};

// Each entry is a glob for one path component, or for consecutive
// components when it contains `/`. A leading `/` anchors it at the
// filesystem root. `*` matches any characters (`/` excluded) and `?` one.
// Matching ignores case. There is no implicit suffix: `secrets` denies a
// folder or file named exactly `secrets`, not `secrets.ts`; write
// `.env.*` or `id_rsa*` to cover variants.
const key_extensions = [
	'pem',
	'key',
	'keytab',
	'ppk',
	'p8',
	'pfx',
	'p12',
	'jks',
	'keystore',
	'kdbx',
	'tfstate',
];

// Backup suffixes: key.pem.bak is denied, keyboard.key.ts is not.
const backups = ['bak', 'old', 'orig', 'backup', 'save', 'tmp'];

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
	'.vault-token',
	// Environment and package-manager tokens
	'.env',
	'.env.*',
	'*.env',
	'.envrc',
	'.direnv',
	'.npmrc',
	'.pypirc',
	'.netrc',
	'_netrc',
	'.pgpass',
	'.my.cnf',
	'.htpasswd',
	'auth.json',
	'credentials',
	'credentials.json',
	'credentials.toml',
	'.secret',
	'.secrets',
	'secrets',
	// Private keys, certificates, keystores and Terraform state, with
	// backups such as key.pem.bak and key.pem~
	'id_rsa*',
	'id_dsa*',
	'id_ecdsa*',
	'id_ed25519*',
	...key_extensions.flatMap((ext) => [
		`*.${ext}`,
		`*.${ext}~`,
		...backups.map((backup) => `*.${ext}.${backup}`),
	]),
	// Shell history and browser profiles
	'.*_history',
	'.mozilla',
	'.config/google-chrome',
	'.config/chromium',
	// Process environments (API keys) and devices
	'/proc',
	'/dev',
];

// Names that are never denied, whatever entry matches them: committed
// templates of env files.
export const DEFAULT_ALLOWLIST: readonly string[] = [
	'.env.example',
	'.env.sample',
	'.env.template',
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

export function create_guardrails(
	options: {
		deny?: readonly string[];
		// false: writes outside the workspace follow the edit mode too.
		review_outside?: boolean;
	} = {},
): Guardrails {
	const review_outside = options.review_outside ?? true;

	const patterns = denylist(options.deny)
		.map(compile)
		.filter((p) => p !== undefined);

	const allowed = new Set(
		DEFAULT_ALLOWLIST.map((name) =>
			name.normalize('NFC').toLowerCase(),
		),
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
			return review_outside && !inside(path, root);
		},
		read_hard_link(path) {
			return path.split('/').includes('node_modules');
		},
	};
}

export const default_guardrails = create_guardrails();
