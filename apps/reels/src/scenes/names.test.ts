import { expect, test } from 'vite-plus/test';
import { reel_names } from '../stage/frames.ts';
import { scenes } from './index.ts';

test('every reel name selects exactly one scene, in stage order', () => {
	expect(scenes.map((scene) => scene.name)).toEqual([...reel_names]);
	expect(new Set(reel_names).size).toBe(reel_names.length);
});
