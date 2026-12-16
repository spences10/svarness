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

// What main.ts and the tests give the app component.
export type AppProps = {
	conversation: Conversation;
	// What kind of run this is (Live, Offline demo): the header shows it
	// until a model is chosen.
	mode: string;
	services?: AppServices;
	// Providers, models and sign-ins; absent in the offline demo.
	models?: ModelServices;
	// Shown once at start, e.g. why the credential file is not used.
	startup_notice?: StartupNotice;
	settings?: Settings;
	// Prompts from earlier sessions in this workspace, oldest first.
	earlier_prompts?: () => readonly string[];
	// Shown as a reply while the conversation is empty. Never saved.
	welcome?: string;
	// Where relative image paths in the draft are resolved from.
	cwd?: string;
	// The clock for the double-Esc window; tests inject their own.
	now?: () => number;
	// Extensions and what a live session started for them.
	extensions?: ExtensionRuntime;
};
