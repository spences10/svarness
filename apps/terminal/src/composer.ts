// The composer's placeholder, or the suggested prompt in its place. A
// textarea only shows a placeholder while it is empty, so the ghost text
// needs no other condition.
export function composer_hint(
	idle: boolean,
	suggestion: string,
): string {
	if (!idle) return 'Enter queues · Alt+Enter steers this turn…';

	return suggestion || 'Ask a question · @ file · / command…';
}
