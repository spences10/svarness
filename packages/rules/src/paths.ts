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

export function is_home_path(path: string) {
	return path === '~' || path.startsWith('~/');
}

export function expand_home(path: string, home: string) {
	return is_home_path(path) ? home + path.slice(1) : path;
}

export function starts_with_parent_segment(
	relative_path: string,
	separator: '/' | '\\',
) {
	return (
		relative_path === '..' ||
		relative_path.startsWith(`..${separator}`)
	);
}
