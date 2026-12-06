/**
 * The stage: loads before the browser twin's client, puts the fake
 * server in its place, then plays the scene named in the address,
 * `?scene=components&theme=midnight`, over and over. With reduced
 * motion it shows the scene's end and stops.
 */
import { themes } from '@svarness/view';
import { scene as components } from '../scenes/components/scene';
import { create_director } from './director';
import { install_fake_server } from './fake-server';
import type { Scene } from './types';

export const scenes: readonly Scene[] = [components];

const params = new URLSearchParams(location.search);

const slug = (name: string) =>
	name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const theme =
	themes.find((each) => slug(each.name) === params.get('theme')) ??
	themes[0];

const scene =
	scenes.find((each) => each.name === params.get('scene')) ??
	scenes[0];

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { director, on_action, start } = create_director(theme, still);

install_fake_server(on_action);

start();

async function play() {
	do {
		director.clear();
		await scene.play(director);
	} while (!still);
}

// The client mounts after this module; the director waits for it.
void play();
