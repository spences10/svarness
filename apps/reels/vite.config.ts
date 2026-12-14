import { PhotonImage } from '@silvia-odwyer/photon-node';
import {
	SplashScene,
	splash_size,
	themes,
	type Theme,
} from '@svarness/presentation';
import type { ReelViewport } from '@svarness/presentation/reels';
import { defineConfig } from 'vite';
import { frames } from './src/frames.ts';
import { reel_palettes } from './src/palette.ts';

// Rasterise the terminal's own artwork at 2× the reel resolution. Only
// the selected PNG, not the scene renderer or the encoder, ships to the page.
function splash_png(theme: Theme, viewport: ReelViewport) {
	const size = splash_size(viewport.cols, {
		width: viewport.cw * 2,
		height: viewport.ch * 2,
	});

	if (!size) throw new Error('The splash does not fit the reel.');
	const scene = new SplashScene(size, theme, { animate: false });

	const image = new PhotonImage(
		scene.render(),
		size.width,
		size.height,
	);

	try {
		return image.get_bytes();
	} finally {
		image.free();
	}
}

export default defineConfig({
	define: { reel_themes: JSON.stringify(reel_palettes) },
	base: '/reels/build/',
	plugins: [
		{
			name: 'reel-splashes',
			generateBundle() {
				for (const [i, { slug }] of reel_palettes.entries()) {
					for (const viewport of Object.values(frames)) {
						this.emitFile({
							type: 'asset',
							fileName: `splash-${slug}-${viewport.shape}.png`,
							source: splash_png(themes[i], viewport),
						});
					}
				}
			},
		},
	],
	build: {
		outDir: '../site/static/reels/build',
		emptyOutDir: true,
	},
});
