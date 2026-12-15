// Which language server handles a file, and where its workspace starts.
import { existsSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';

export type ServerConfig = {
	language: string;
	command: string;
	args: readonly string[];
	install_hint: string;
};

const servers: readonly ServerConfig[] = [
	{
		language: 'typescript',
		command: 'typescript-language-server',
		args: ['--stdio'],
		install_hint:
			'Install it with: npm install -g typescript typescript-language-server',
	},
	{
		language: 'svelte',
		command: 'svelteserver',
		args: ['--stdio'],
		install_hint:
			'Install it with: npm install -g svelte-language-server',
	},
	{
		language: 'python',
		command: 'pyright-langserver',
		args: ['--stdio'],
		install_hint: 'Install it with: npm install -g pyright',
	},
	{
		language: 'go',
		command: 'gopls',
		args: ['serve'],
		install_hint:
			'Install it with: go install golang.org/x/tools/gopls@latest',
	},
	{
		language: 'rust',
		command: 'rust-analyzer',
		args: [],
		install_hint:
			'Install rust-analyzer and put it on PATH (rustup component add rust-analyzer).',
	},
];

// The language id the server expects, by extension.
const language_ids = new Map([
	['.ts', 'typescript'],
	['.mts', 'typescript'],
	['.cts', 'typescript'],
	['.tsx', 'typescriptreact'],
	['.js', 'javascript'],
	['.mjs', 'javascript'],
	['.cjs', 'javascript'],
	['.jsx', 'javascriptreact'],
	['.svelte', 'svelte'],
	['.py', 'python'],
	['.go', 'go'],
	['.rs', 'rust'],
]);

const server_languages: ReadonlyMap<string, string> = new Map(
	[...language_ids].map(([extension, id]) => [
		extension,
		id.startsWith('typescript') || id.startsWith('javascript')
			? 'typescript'
			: id,
	]),
);

const workspace_markers = [
	'svelte.config.js',
	'svelte.config.ts',
	'tsconfig.json',
	'jsconfig.json',
	'package.json',
	'pyproject.toml',
	'Cargo.toml',
	'go.mod',
];

const extension_of = (file: string) => extname(file).toLowerCase();

// The language of a file, or undefined when no server handles it.
export const language_of = (file: string) =>
	server_languages.get(extension_of(file));

export const language_id_of = (file: string) =>
	language_ids.get(extension_of(file)) ?? 'plaintext';

export const server_for = (language: string) =>
	servers.find((server) => server.language === language);

// Whether a path is inside a directory.
export function inside(directory: string, path: string) {
	const from = relative(directory, path);

	return (
		from === '' || (!from.startsWith('..') && !from.startsWith('/'))
	);
}

// The nearest folder above the file with a project marker, kept inside the
// workspace; the workspace itself when none has one.
export function workspace_root(file: string, cwd: string) {
	for (
		let directory = dirname(resolve(file));
		inside(cwd, directory) && directory !== cwd;
		directory = dirname(directory)
	)
		if (workspace_markers.some((m) => existsSync(join(directory, m))))
			return directory;

	return cwd;
}
