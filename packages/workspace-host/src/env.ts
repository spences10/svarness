// Hidden env vars for shell commands and language servers.
export const default_hidden_env: readonly string[] = [
	'*TOKEN*',
	'*SECRET*',
	'*PASSWORD*',
	'*PASSWD*',
	'*API_KEY*',
	'*APIKEY*',
	'*_KEY',
	'*CREDENTIAL*',
	'*PRIVATE*',
	'AWS_*',
	'AZURE_*',
	'GOOGLE_APPLICATION_CREDENTIALS',
	'OPENAI_*',
	'ANTHROPIC_*',
	'GEMINI_*',
	'GH_TOKEN',
	'GITHUB_TOKEN',
	'NPM_TOKEN',
	'DATABASE_URL',
	'SVARNESS_*',
];

// A case-insensitive glob on the name, with * matching any characters.
const glob = (entry: string) =>
	new RegExp(
		'^' +
			entry
				.replace(/[\\^$.|+()[\]{}?]/g, '\\$&')
				.replaceAll('*', '.*') +
			'$',
		'i',
	);

export function hidden_names(hidden = default_hidden_env) {
	const patterns = hidden.map(glob);

	return (name: string) =>
		patterns.some((pattern) => pattern.test(name));
}
