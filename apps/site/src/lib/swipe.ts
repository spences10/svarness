import { prefersReducedMotion } from 'svelte/motion';

// Reveal whole character cells in a repeating tile, not one DOM node per pixel.
function dissolve() {
	const tile = document.createElement('canvas');
	const columns = 16;
	const rows = 12;
	const steps = 12;
	const width = 12;
	const height = 18;
	const duration = 150;
	tile.width = columns * width;
	tile.height = rows * height;
	const context = tile.getContext('2d');

	if (!context) return;

	const cells = Array.from({ length: columns * rows }, (_, i) => ({
		x: (i % columns) * width,
		y: Math.floor(i / columns) * height,
		step: Math.floor(Math.random() * steps) + 1,
	}));

	const frames = Array.from({ length: steps + 1 }, (_, step) => {
		for (const cell of cells) {
			if (cell.step === step)
				context.fillRect(cell.x, cell.y, width, height);
		}

		return { maskImage: 'url(' + tile.toDataURL() + ')' };
	});

	// Let a little of the text colour through the outgoing snapshot at cell edges.
	const grid = {
		maskImage:
			'linear-gradient(to right, #000e 1px, black 1px), linear-gradient(to bottom, #000e 1px, black 1px)',
		maskSize: width + 'px ' + height + 'px',
		maskComposite: 'intersect',
	};

	document.documentElement.animate([grid, grid], {
		pseudoElement: '::view-transition-old(root)',
		duration,
	});
	document.documentElement.animate(frames, {
		pseudoElement: '::view-transition-new(root)',
		duration,
	});
}

export function swipe(
	kind: 'page' | 'theme',
	update: () => void | Promise<void>,
) {
	if (!document.startViewTransition || prefersReducedMotion.current) {
		void update();

		return;
	}

	const transition = document.startViewTransition(update);

	transition.types?.add(kind);
	transition.ready
		.then(kind === 'page' ? dissolve : undefined)
		.catch(() => {});
}
