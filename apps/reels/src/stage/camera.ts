/** The reel’s camera scales and moves the page’s body onto an element. */

const move_ms = 700;

/** Below this the camera stays out: the move would read as a twitch. */
const least_zoom = 1.25;

const clamp = (value: number, least: number, most: number) =>
	Math.max(least, Math.min(most, value));

/** Where the body must go for `box` to sit in the middle at `zoom`. */
export function aim(
	box: { x: number; y: number; width: number; height: number },
	zoom: number,
	frame: { width: number; height: number },
) {
	const middle_x = box.x + box.width / 2;
	const middle_y = box.y + box.height / 2;

	// Never show past the page's edges.
	const x = clamp(
		frame.width / 2 - middle_x * zoom,
		frame.width * (1 - zoom),
		0,
	);

	const y = clamp(
		frame.height / 2 - middle_y * zoom,
		frame.height * (1 - zoom),
		0,
	);

	return { x, y, zoom };
}

export function create_camera(still: boolean) {
	const body = document.body;

	body.style.transformOrigin = '0 0';

	if (!still)
		body.style.transition = `transform ${move_ms}ms cubic-bezier(0.4, 0, 0.2, 1)`;

	return {
		/** Moves onto the target; `null` shows the whole page. */
		look(target: Element | null, zoom = 1.6) {
			const frame = { width: innerWidth, height: innerHeight };

			// Bring it into its scroll box first, as a reader would. Only
			// the stage's own boxes scroll (keep-to-itself.ts).
			target?.scrollIntoView({ block: 'center' });

			if (!target) {
				body.style.transform = '';

				// Back to the newest text, so the page follows it again.
				const scroller = document.querySelector('.transcript');

				scroller?.scrollTo({ top: scroller.scrollHeight });

				return;
			}

			// On a phone the whole page is already close: only scroll.
			if (zoom <= 1 || innerWidth < 600) {
				body.style.transform = '';

				return;
			}

			// Measure as if the camera were out, then aim.
			const current = body.style.transform;

			body.style.transition = 'none';
			body.style.transform = '';

			const box = target.getBoundingClientRect();

			body.style.transform = current;
			// oxlint-disable-next-line no-meaningless-void-operator -- reading the width forces a reflow so the transform restarts
			void body.offsetWidth;

			if (!still)
				body.style.transition = `transform ${move_ms}ms cubic-bezier(0.4, 0, 0.2, 1)`;

			// Never so close that the target itself is cut off.
			const fit = Math.min(
				zoom,
				(frame.width * 0.94) / box.width,
				(frame.height * 0.94) / box.height,
			);

			// A small zoom only nudges the picture: keep the whole page.
			if (fit < least_zoom) {
				body.style.transform = '';

				return;
			}

			const { x, y } = aim(box, fit, frame);

			body.style.transform = `translate(${x}px, ${y}px) scale(${fit})`;
		},

		move_ms: still ? 0 : move_ms,
	};
}
