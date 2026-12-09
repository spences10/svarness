import { expect, test } from 'bun:test';
import { reel_names } from '../stage/frames.ts';
import { scenes } from './index.ts';

test('the site lists every scene, in the same order', () => {
	expect(scenes.map((scene) => scene.name)).toEqual([...reel_names]);
});
