import type { LiveLaunch } from '@svarness/app/args';
import type { SlashResult } from '@svarness/app/commands/run';
import type {
	AppServices,
	ModelServices,
} from '@svarness/app/services';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import type { Conversation } from '@svarness/core';
import type { StartupNotice } from '@svarness/presentation';
import type {
	ExtensionPanel,
	ExtensionRuntime,
} from './extensions/index.ts';

export type AppPanel =
	| Exclude<SlashResult['kind'], 'message' | 'done'>
	| ExtensionPanel;

export type AppProps = {
	conversation: Conversation;
	mode: string;
	services?: AppServices;
	models?: ModelServices;
	launch?: Pick<LiveLaunch, 'resume' | 'prompt'>;
	startup_notice?: StartupNotice;
	settings?: Settings;
	earlier_prompts?: () => readonly string[];
	welcome?: string;
	cwd?: string;
	now?: () => number;
	extensions?: ExtensionRuntime;
};
