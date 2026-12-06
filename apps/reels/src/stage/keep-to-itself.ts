/**
 * Inside the site's page, keeps the stage to itself: a real
 * `scrollIntoView()` scrolls every page around the frame too, and a
 * real `focus()` takes the keyboard from the reader. Both are made to
 * act on the stage alone.
 */

/**
 * Whether a box scrolls, up and down: by the reader, or (hidden
 * overflow, as the reel's transcript) from code.
 */
const scrolls = (box: Element) =>
	getComputedStyle(box).overflowY !== 'visible' &&
	box.scrollHeight > box.clientHeight;

/** The boxes around an element that scroll, the nearest first. */
function* scrolled_by(el: Element) {
	for (let box = el.parentElement; box; box = box.parentElement)
		if (scrolls(box)) yield box;
}

/** Scrolls one box so that `el` is in it, as `block` asks. */
function scroll_box(
	box: Element,
	el: Element,
	block: ScrollLogicalPosition,
) {
	const seen = box.getBoundingClientRect();
	const at = el.getBoundingClientRect();
	const top = seen.top;
	const bottom = top + box.clientHeight;

	if (block === 'start') box.scrollTop += at.top - top;
	else if (block === 'end') box.scrollTop += at.bottom - bottom;
	else if (block === 'center')
		box.scrollTop +=
			at.top + at.height / 2 - (top + box.clientHeight / 2);
	else if (at.top < top) box.scrollTop += at.top - top;
	else if (at.bottom > bottom) box.scrollTop += at.bottom - bottom;
}

export function keep_to_itself() {
	if (window === window.parent) return;

	Object.assign(Element.prototype, {
		// The stage and the client pass options, never the old boolean.
		scrollIntoView(this: Element, options?: ScrollIntoViewOptions) {
			const block = options?.block ?? 'start';

			for (const box of scrolled_by(this))
				scroll_box(box, this, block);
		},
	});

	Object.assign(HTMLElement.prototype, {
		focus(this: HTMLElement, options?: FocusOptions) {
			if (!options?.preventScroll) this.scrollIntoView();
			this.dispatchEvent(new FocusEvent('focus'));
			this.dispatchEvent(
				new FocusEvent('focusin', { bubbles: true }),
			);
		},
	});
}
