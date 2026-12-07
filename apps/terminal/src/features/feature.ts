import type { Theme } from '@svarness/view';
import type { TextareaRenderable } from 'opentui-svelte/core';
import type { Component } from 'svelte';
import type { Choice } from '../commands';

// A slash command a feature adds. The picker, /help, the system prompt
// and the docs test read these, so a feature's commands show up without
// editing commands.ts.
export type FeatureCommand = Choice & {
	// Choosing it from the picker types `/name ` instead of running it.
	takes_args?: boolean;
};

// What a feature command asks the app to do next.
export type FeatureResult =
	| { kind: 'message'; text: string }
	// Opens a panel the feature returns from `panel(id)`.
	| { kind: 'panel'; panel: string }
	// `after` runs once the app has cleared the command from the composer.
	| { kind: 'done'; after?: () => void };

// What a live session lends features. Not given in the offline demo.
export type LiveContext = {
	// Where provider credentials are stored; a feature's own keys sit beside them.
	auth_path: string;
};

// What the app lends a mounted feature.
export type FeatureHost = {
	composer: () => TextareaRenderable | undefined;
	theme: () => Theme;
	// Shows an error under the composer.
	report: (message: string) => void;
};

// The key event features see, from opentui's onKeyPress and onKeyRelease.
export type FeatureKey = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift?: boolean;
	repeated?: boolean;
	eventType?: string;
};

// Props every feature panel receives from the app.
export type PanelProps = {
	theme: Theme;
	// message: what happened; failed shows it as an error.
	onclose: (message?: string, failed?: boolean) => void;
};

// A panel shown over the app, with the feature's own props. Made with
// feature_panel, which checks the props against the component.
export type FeaturePanel = {
	component: Component<PanelProps>;
	props: object;
};

export function feature_panel<P extends object>(
	component: Component<P & PanelProps>,
	props: P,
): FeaturePanel {
	// SAFETY: the app renders it with `props` and PanelProps, which is P & PanelProps.
	return {
		component: component as Component<PanelProps>,
		props,
	};
}

// A feature inside one running app. Every part is optional.
export type MountedFeature = {
	run?(
		command: string,
		args: string,
	): FeatureResult | Promise<FeatureResult>;
	panel?(id: string): FeaturePanel | undefined;
	// A key press or repeat while the composer has the keys. True when used.
	key?(key: FeatureKey): boolean;
	// The composer's title while the feature is busy; empty otherwise.
	title?(): string;
	dispose?(): void;
};

// One feature: its commands, what it needs from a live session, and what
// it adds to the app. Listed in features/index.ts.
export type Feature<State = unknown> = {
	id: string;
	commands: readonly FeatureCommand[];
	// Called once per live session; the result is passed to mount.
	start?(live: LiveContext): State;
	// Called once while the app starts, so Svelte lifecycle hooks work here.
	// `state` is undefined in the offline demo.
	mount(host: FeatureHost, state: State | undefined): MountedFeature;
};
