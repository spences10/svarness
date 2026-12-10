// The draft's lines a textarea cannot show: past its height cap the box
// scrolls itself, so only its own metrics know how many there are. Above the
// view when it is scrolled down, otherwise below. Undefined before it has a
// line height.
export function textarea_hidden(
	box: HTMLTextAreaElement,
): { count: number; above: boolean } | undefined {
	const style = getComputedStyle(box);
	const line = parseFloat(style.lineHeight);

	const padding =
		(parseFloat(style.paddingTop) || 0) +
		(parseFloat(style.paddingBottom) || 0);

	if (!line) return undefined;

	const rows = (height: number) =>
		Math.max(0, Math.round((height - padding) / line));

	const above = Math.max(0, Math.round(box.scrollTop / line));

	const below = Math.max(
		0,
		rows(box.scrollHeight) - above - rows(box.clientHeight),
	);

	return above
		? { count: above, above: true }
		: { count: below, above: false };
}
