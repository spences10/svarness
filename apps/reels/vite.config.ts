import { defineConfig } from 'vite';
import { reel_palettes } from './src/palette.ts';

export default defineConfig({
	define: { reel_themes: JSON.stringify(reel_palettes) },
	base: '/reels/build/',
	build: {
		outDir: '../site/static/reels/build',
		emptyOutDir: true,
	},
});
