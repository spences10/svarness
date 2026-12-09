// `pnpm run splash:gallery`: every splash version on one screen.
import { themes } from '@svarness/view';
import { render } from 'opentui-svelte';
import Gallery from './src/splash-gallery.svelte';
import { version } from './src/version.ts';

await render(Gallery, {
	renderer: { exitOnCtrlC: true, useMouse: true },
	props: { theme: themes[0], version },
});
