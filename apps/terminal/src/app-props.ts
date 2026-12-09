import type { Conversation } from '@svarness/core';
import type { ExtensionSlot } from './extensions';
import type { StartupNotice } from './notice';
import type { AppServices, ModelServices } from './services';
import type { Settings } from './settings.svelte';

// What main.ts and the tests give the app component.
export type AppProps = {
	conversation: Conversation;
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
	extensions?: readonly ExtensionSlot[];
};
