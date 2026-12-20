export function git_env(
	source: Readonly<Record<string, string | undefined>>,
) {
	const env = { ...source };
	delete env.GIT_DIR;
	delete env.GIT_WORK_TREE;
	delete env.GIT_INDEX_FILE;
	delete env.GIT_COMMON_DIR;
	env.GIT_TERMINAL_PROMPT = '0';

	return env;
}

export function config_dir_parts(
	home: string,
	env: Readonly<Record<string, string | undefined>>,
) {
	const base = env.XDG_CONFIG_HOME
		? [env.XDG_CONFIG_HOME]
		: [home, '.config'];

	return [...base, 'svarness'];
}

export function is_home_path(path: string) {
	return path === '~' || path.startsWith('~/');
}

export function expand_home(path: string, home: string) {
	return is_home_path(path) ? home + path.slice(1) : path;
}

// Without a separator, eval and destructive commands treat even '..notes' as outside.
export const outside_root = (
	path: string,
	is_absolute: (path: string) => boolean,
	sep: '/' | '\\' | '' = '',
) =>
	is_absolute(path) || path === '..' || path.startsWith(`..${sep}`);
