/** Every reel, in the order the site shows them; the first is the hero. */
import type { Scene } from '../stage/types';
import { scene as components } from './components/scene';
import { scene as queue } from './queue/scene';
import { scene as review } from './review/scene';
import { scene as shell } from './shell/scene';
import { scene as showreel } from './showreel/scene';
import { scene as skills } from './skills/scene';
import { scene as thinking } from './thinking/scene';
import { scene as widgets } from './widgets/scene';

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
