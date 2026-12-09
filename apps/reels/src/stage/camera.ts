/**
 * The reel's camera and captions. The camera scales and moves the
 * page's body onto an element; a caption sits over it, outside the
 * body, so it never moves with the camera.
 */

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

/** The caption over the reel, with its styles, outside the body. */
function add_caption() {
	const caption = document.createElement('div');

	caption.className = 'reel-caption';
	document.documentElement.append(caption);

	const style = document.createElement('style');

	style.textContent = `
		.reel-caption {
			position: fixed; left: 50%; bottom: 28px; z-index: 10;
			transform: translateX(-50%); max-width: 80%;
			padding: 10px 18px; border-radius: 999px;
			background: var(--surface); color: var(--text);
			border: 1px solid var(--accent); font: 600 18px/1.3 ui-monospace, monospace;
			box-shadow: 0 6px 30px rgb(0 0 0 / 0.35);
			opacity: 0; transition: opacity 300ms ease; pointer-events: none;
		}
		.reel-caption.shown { opacity: 1; }
		html, body { overflow: hidden; }
		/*
		 * The reel scrolls the transcript from code. A scrolling box is
		 * its own layer, and scaled into the site's frame its edge shows
		 * as a faint seam; hidden overflow draws none, and no scrollbar.
		 */
		.transcript { overflow-y: hidden; }
		@media (max-width: 600px) {
			.reel-caption { font-size: 13px; bottom: 16px; max-width: 90%; border-radius: 12px; }
		}
	`;
	document.head.append(style);

	return caption;
}

export function create_camera(still: boolean) {
	const body = document.body;

	body.style.transformOrigin = '0 0';

	if (!still)
		body.style.transition = `transform ${move_ms}ms cubic-bezier(0.4, 0, 0.2, 1)`;

	const caption = add_caption();

	return {
		/** Moves onto what `selector` finds; `null` shows the whole page. */
		look(selector: string | null, zoom = 1.6) {
			const frame = { width: innerWidth, height: innerHeight };

			// The last match: the newest card of its kind.
			const target = selector
				? [...document.querySelectorAll(selector)].at(-1)
				: null;

			// Bring it into its scroll box first, as a reader would. Only
			// the stage's own boxes scroll (keep-to-itself.ts).
			target?.scrollIntoView({ block: 'center' });

			if (!target) {
				body.style.transform = '';

				// Back to the newest text, so the page follows it again.
				const scroller = document.querySelector('.transcript-wrap');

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

		title(text: string | null) {
			if (text) caption.textContent = text;

			caption.classList.toggle('shown', Boolean(text));
		},

		move_ms: still ? 0 : move_ms,
	};
}
