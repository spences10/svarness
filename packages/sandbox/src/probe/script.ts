// What a probe looks for in an image, and how its output becomes the
// one line a model is shown. Ported from werker's image probe
// (../werkerai/packages/runtime/src/sandbox/probe-script.ts, MIT).
// A probe finds only what is on these lists: a tool that is not on
// one is invisible to it.

/** Languages, each with the command that prints its version. */
const languages = [
	['python3', 'python3 --version'],
	['node', 'node --version'],
	['bun', 'bun --version'],
	['deno', 'deno --version'],
	['go', 'go version'],
	['java', 'java -version'],
	['ruby', 'ruby --version'],
	['php', 'php --version'],
	['rustc', 'rustc --version'],
	['gcc', 'gcc --version'],
	['Rscript', 'Rscript --version'],
] as const;

/** Package managers, named after the languages when found. */
const package_managers = [
	'pip',
	'pip3',
	'uv',
	'npm',
	'pnpm',
	'yarn',
	'cargo',
	'apk',
	'apt-get',
] as const;

/** Command-line tools work is often written against. */
const probed_tools = [
	'git',
	'curl',
	'wget',
	'jq',
	'make',
	'bash',
	'zip',
	'unzip',
	'tar',
	'sqlite3',
	'psql',
	'ffmpeg',
	'convert',
	'magick',
	'rsvg-convert',
	'pandoc',
	'gnuplot',
	'dot',
	'pdftotext',
	'tesseract',
	'chromium',
	'chromium-browser',
	'google-chrome',
] as const;

/** Python modules looked for by import name. */
const python_modules = [
	'numpy',
	'pandas',
	'matplotlib',
	'scipy',
	'sklearn',
	'seaborn',
	'plotly',
	'PIL',
	'requests',
	'httpx',
	'bs4',
	'lxml',
	'openpyxl',
	'yaml',
	'pytest',
	'playwright',
] as const;

/**
 * What an image needs to be used: the hand-in runs both inside the
 * sandbox (hand-in.ts). An image without one is not used.
 */
export const required_tools = ['git', 'tar'] as const;

/**
 * What is said to be missing when it is: the tools an agent most often
 * assumes, so their absence is stated instead of left to be guessed.
 */
const expected = ['python3', 'node', 'git', 'curl'] as const;

/** The Python packages said to be missing when Python is there without them. */
const expected_modules = ['numpy', 'pandas', 'matplotlib'] as const;

const probed_commands = [
	...languages.map(([name]) => name),
	...package_managers,
	...probed_tools,
];

/**
 * The probe: one POSIX `sh` command that prints a line per thing
 * found (`os=`, `cmd=`, `ver=`, `py=`, `npm=`). It only reads, and
 * needs no network.
 */
export const probe_script = [
	'if [ -r /etc/os-release ]; then . /etc/os-release; echo "os=${PRETTY_NAME:-$NAME}"; fi',
	`for c in ${probed_commands.join(' ')}; do command -v "$c" >/dev/null 2>&1 && echo "cmd=$c"; done`,
	...languages.map(
		([name, version]) =>
			`command -v ${name} >/dev/null 2>&1 && echo "ver=${name} $(${version} 2>&1 | head -n 1)"`,
	),
	`command -v python3 >/dev/null 2>&1 && python3 -c 'import importlib.util as u
for m in (${python_modules.map((name) => `"${name}"`).join(', ')}):
    try:
        if u.find_spec(m): print("py=" + m)
    except Exception:
        pass'`,
	`command -v npm >/dev/null 2>&1 && npm ls -g --depth=0 --parseable 2>/dev/null | sed -n 's|.*/node_modules/||p' | sed 's/^/npm=/'`,
	'echo probe=done',
].join('\n');

/** What a probe found, read from its output. */
export type ImageContents = {
	os: string | null;
	/** Commands found on the path. */
	commands: string[];
	/** A language's version, by its command. */
	versions: Record<string, string>;
	python_modules: string[];
	/** Packages installed globally with npm, beside npm itself. */
	npm_packages: string[];
};

/** The first version number in a line a `--version` command printed. */
const version_in = (line: string) =>
	/\d+(\.\d+)+/.exec(line)?.[0] ?? null;

/**
 * Reads a probe's output. Null when the probe did not run to its
 * end, so half an answer is never taken for the whole.
 */
export function read_probe(output: string): ImageContents | null {
	const lines = output.split('\n').map((line) => line.trim());

	if (!lines.includes('probe=done')) return null;

	const values = (key: string) =>
		lines
			.filter((line) => line.startsWith(`${key}=`))
			.map((line) => line.slice(key.length + 1).trim())
			.filter(Boolean);

	const versions: Record<string, string> = {};

	for (const value of values('ver')) {
		const [name = '', ...rest] = value.split(' ');
		const version = version_in(rest.join(' '));

		if (name && version) versions[name] = version;
	}

	return {
		os: values('os')[0] ?? null,
		commands: [...new Set(values('cmd'))],
		versions,
		python_modules: [...new Set(values('py'))],
		npm_packages: [...new Set(values('npm'))].filter(
			(name) => name !== 'npm' && name !== 'corepack',
		),
	};
}

/** At most `most` names, then how many more there were. */
function some(names: readonly string[], most = 20) {
	const shown = names.slice(0, most).join(', ');

	return names.length > most
		? `${shown} and ${names.length - most} more`
		: shown;
}

/**
 * What a probe found, in the one line the model and an agent
 * are shown: the system, languages with versions, package managers,
 * packages, tools, and which of the usual tools are missing.
 */
export function contents_line(found: ImageContents) {
	const has = (name: string) => found.commands.includes(name);

	const language_names = languages.flatMap(([name]) => {
		if (!has(name)) return [];

		const version = found.versions[name];

		return [version ? `${name} ${version}` : name];
	});

	const parts = [
		found.os ? `${found.os}.` : null,
		language_names.length
			? `Languages: ${language_names.join(', ')}.`
			: 'Languages: none found.',
	];

	const managers = package_managers.filter(has);

	if (managers.length)
		parts.push(`Package managers: ${managers.join(', ')}.`);

	if (found.python_modules.length)
		parts.push(`Python packages: ${some(found.python_modules)}.`);

	if (found.npm_packages.length)
		parts.push(`Global npm packages: ${some(found.npm_packages)}.`);

	const found_tools = probed_tools.filter(has);

	if (found_tools.length)
		parts.push(`Tools: ${found_tools.join(', ')}.`);

	// With Python, the packages a plan most often assumes are named
	// when they are missing too. Nothing absent is named anywhere but
	// here, so a reader never takes it for installed.
	const missing = [
		...expected.filter((name) => !has(name)),
		...(has('python3')
			? expected_modules.filter(
					(name) => !found.python_modules.includes(name),
				)
			: []),
	];

	if (missing.length)
		parts.push(`Not installed: ${missing.join(', ')}.`);

	return parts.filter(Boolean).join(' ');
}

/** Which of the required tools the image lacks. */
export const missing_required = (found: ImageContents) =>
	required_tools.filter((name) => !found.commands.includes(name));
