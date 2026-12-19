export function starts_with_parent_segment(
	relative_path: string,
	separator: '/' | '\\',
) {
	return (
		relative_path === '..' ||
		relative_path.startsWith(`..${separator}`)
	);
}
