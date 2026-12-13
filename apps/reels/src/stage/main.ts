/**
 * The stage: loads before the browser twin's client, puts the fake
 * server in its place, then plays the scene named in the address,
 * `?scene=showreel&theme=midnight&shape=wide`, over and over. With
 * `?still` it shows the scene's end and stops; the site can pause it.
 */
import { themes } from '@svarness/view';
import { scenes } from '../scenes/index.ts';
import { create_director } from './director.ts';
import { install_fake_server } from './fake-server.ts';
import type { ReelControl } from './frames.ts';
import { keep_to_itself } from './keep-to-itself.ts';
import type { Shape } from './types.ts';

const params = new URLSearchParams(location.search);

const slug = (name: string) =>
	name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const theme =
	themes.find((each) => slug(each.name) === params.get('theme')) ??
	themes[0];

const scene =
	scenes.find((each) => each.name === params.get('scene')) ??
	scenes[0];

const shape: Shape = params.get('shape') === 'tall' ? 'tall' : 'wide';

// `?still`, for the stills script, shows the end and stops. Reduced
// motion is the site's to honour: it shows the still and only runs a
// reel when the visitor presses play.
const still = params.has('still');

keep_to_itself();

install_fake_server((action) => on_action(action));

const { director, controls, on_action, start } = create_director(
	theme,
	still,
	shape,
);

start();

// The site's play button posts a ReelControl (frames.ts). Only the
// site's own page, the same origin, is heard; any other message has no
// `reel_control` and is ignored.
addEventListener(
	'message',
	({ origin, data }: MessageEvent<Partial<ReelControl> | null>) => {
		if (origin !== location.origin) return;

		if (data?.reel_control === 'pause') controls.pause();

		if (data?.reel_control === 'resume') controls.resume();
	},
);

/** Tells the site frame and the stills and play scripts the scene ended. */
function ended() {
	parent.postMessage({ reel: scene.name, ended: true }, '*');
	console.info(`reel-ended:${scene.name}`);
}

async function play() {
	do {
		director.clear();
		await scene.play(director);

		if (still) await director.look(null);
		ended();
	} while (!still);
}

// The client mounts after this module; the director waits for it.
void play();
