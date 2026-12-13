/** The landing page demos first, followed by the other playable reels. */
import type { Scene } from '../stage/types.ts';
import { agents_scene } from './agents/scene.ts';
import { scene as components } from './components/scene.ts';
import { scene as queue } from './queue/scene.ts';
import { scene as shell } from './shell/scene.ts';
import { scene as showreel } from './showreel/scene.ts';
import { scene as skills } from './skills/scene.ts';
import { scene as thinking } from './thinking/scene.ts';
import { twin_scene } from './twin/scene.ts';
import { views_scene } from './views/scene.ts';
import { scene as widgets } from './widgets/scene.ts';

export const scenes: readonly Scene[] = [
	twin_scene,
	showreel,
	widgets,
	views_scene,
	agents_scene,
	components,
	thinking,
	shell,
	queue,
	skills,
];
