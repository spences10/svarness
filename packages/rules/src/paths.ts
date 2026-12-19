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
