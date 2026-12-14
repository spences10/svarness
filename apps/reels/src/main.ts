import type { ReelRecording } from '@svarness/view/reels';
import { reel_names, type ReelControl } from './frames.ts';
import type { ReelPalette } from './palette.ts';
import { pictures } from './recording.ts';
import { renderer } from './render.ts';

/** Built from the app themes by vite.config.ts. */
declare const reel_themes: ReelPalette[];

const params = new URLSearchParams(location.search);

const scene =
	reel_names.find((name) => name === params.get('scene')) ??
	reel_names[0];

const shape = params.get('shape') === 'tall' ? 'tall' : 'wide';

const theme =
	reel_themes.find((item) => item.slug === params.get('theme')) ??
	reel_themes[0];

const recordings = import.meta.glob<ReelRecording>(
	'../recordings/*.json',
	{ import: 'default' },
);

function ended() {
	parent.postMessage({ reel: scene, ended: true }, location.origin);
	console.info(`reel-ended:${scene}`);
}

// The parent's load handler can post pause before the import or fonts
// finish. Remember that choice even when there's nothing to draw yet.
let paused = false;
let animation: number;
let resume: (() => void) | undefined;

addEventListener(
	'message',
	({ origin, source, data }: MessageEvent<ReelControl | null>) => {
		if (origin !== location.origin || source !== parent) return;

		if (data?.reel_control === 'pause') {
			paused = true;

			if (resume) cancelAnimationFrame(animation);
		}

		if (data?.reel_control === 'resume' && paused) {
			paused = false;
			resume?.();
		}
	},
);

async function load_splash() {
	if (params.has('still')) return;
	const image = new Image();
	image.src = `splash-${theme.slug}-${shape}.png`;

	try {
		await image.decode();

		return image;
	} catch {
		// The recording includes the terminal's block fallback.
		return undefined;
	}
}

async function play() {
	const ctx = document
		.querySelector('canvas')
		?.getContext('2d', { alpha: false });

	if (!ctx) throw new Error('Canvas 2D unavailable');

	const [recording, logo] = await Promise.all([
		recordings[`../recordings/${scene}-${shape}.json`](),
		load_splash(),
		document.fonts.load('400 16px ReelMono'),
		document.fonts.load('800 16px ReelMono'),
	]);

	const draw = renderer(ctx, recording, theme, reel_themes[0], logo);
	const frames = pictures(recording);

	// The parent shows a WebP for reduced motion and only mounts this
	// iframe on request. The stills script takes the WebP from here.
	if (params.has('still')) {
		draw(frames[frames.length - 1]);
		ended();

		return;
	}

	const duration = (recording.ticks * 1000) / recording.fps;
	let start = 0;
	let elapsed = 0;
	let last = frames[0];

	function update(now: number) {
		elapsed = Math.max(0, now - start);

		if (elapsed >= duration) {
			ended();
			start = now;
			elapsed = 0;
		}

		const tick = (elapsed * recording.fps) / 1000;
		const frame = frames.findLast((item) => item.tick <= tick);

		if (frame && frame !== last) {
			draw(frame);
			last = frame;
		}

		animation = requestAnimationFrame(update);
	}

	resume = () => {
		start = performance.now() - elapsed;
		animation = requestAnimationFrame(update);
	};

	draw(last);

	if (!paused) resume();
}

void play();
