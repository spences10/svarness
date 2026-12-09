/** Every reel, in the order the site shows them; the first is the hero. */
import type { Scene } from '../stage/types.ts';
import { scene as components } from './components/scene.ts';
import { scene as queue } from './queue/scene.ts';
import { scene as review } from './review/scene.ts';
import { scene as shell } from './shell/scene.ts';
import { scene as showreel } from './showreel/scene.ts';
import { scene as skills } from './skills/scene.ts';
import { scene as thinking } from './thinking/scene.ts';
import { scene as widgets } from './widgets/scene.ts';

export const scenes: readonly Scene[] = [
	showreel,
	components,
	thinking,
	review,
	shell,
	widgets,
	queue,
	skills,
];
