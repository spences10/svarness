import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import type { ChangeReporter } from '@svarness/core';
import type { ExtensionResult, ExtraTool } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionComposer,
	ExtensionKeyEvent,
} from '@svarness/domain/extension-api';
import type { Theme } from '@svarness/presentation';
import type { TextareaRenderable } from 'opentui-svelte/core';
import type { Component } from 'svelte';

// What the app lends a mounted extension.
export type ExtensionHost = {
	// Only the built-in cursor meter needs the renderable.
	composer: () => TextareaRenderable | undefined;
	draft?(signal?: AbortSignal): ExtensionComposer | undefined;
	// False while viewing an agent or outside the composer.
	main?(): boolean;
	theme: () => Theme;
	// Shows an error under the composer.
	report: (message: string) => void;
	// Opens a panel without a command. If another panel is open it waits
	// until that closes, so the user does not lose their place. `close`
	// takes it away again, for when the reason it opened has passed.
	open_panel: (panel: ExtensionPanel) => {
		close(): void;
		// True while it waits for another panel to close.
		waiting(): boolean;
	};
};

// Props every extension panel receives from the app.
export type PanelProps = {
	theme: Theme;
	// message: what happened; failed shows it as an error.
	onclose: (message?: string, failed?: boolean) => void;
};

// A panel shown over the app, with the extension's own props. Made with
// extension_panel, which checks the props against the component.
export type ExtensionPanel = {
	component: Component<PanelProps>;
	props: object;
};

export function extension_panel<P extends object>(
	component: Component<P & PanelProps>,
	props: P,
): ExtensionPanel {
	// SAFETY: the app renders it with `props` and PanelProps, which is P & PanelProps.
	return {
		component: component as Component<PanelProps>,
		props,
	};
}

// An extension inside one running app. Every part is optional.
export type MountedExtension = {
	run?(
		command: string,
		args: string,
	): ExtensionResult | Promise<ExtensionResult>;
	panel?(id: string): ExtensionPanel | undefined;
	// Only while the composer has focus. True when used.
	key?(key: ExtensionKeyEvent): boolean;
	// Focus was lost. A held key might not get a release.
	blur?(): void;
	// The composer's title while the extension is busy; empty otherwise.
	title?(): string;
	// True while it waits for the user, e.g. a question to answer. The tab
	// title shows it. Reactive.
	waiting?(): boolean;
	dispose?(): void;
};

// One extension: its commands, what it needs from a live session, and what
// it adds to the app. Listed in extensions/index.ts.
export type Extension<State = unknown> = {
	id: string;
	// A switch in F2. Omit for infrastructure such as the file loader.
	switch?: { label: string; hint: string };
	commands: readonly ExtensionCommand[];
	// File extensions can finish loading after the app is mounted.
	additional_commands?(
		state: State | undefined,
	): readonly ExtensionCommand[];
	// Bundled modules that use the same API as extension files.
	setup?(api: ExtensionApi, state: State): void | Promise<void>;
	// Called once per live session; the result is passed to mount.
	start?(live: LiveContext): State;
	// Called once while the app starts, so Svelte lifecycle hooks work here.
	// `state` is undefined in the offline demo.
	mount(
		host: ExtensionHost,
		state: State | undefined,
	): MountedExtension;
	// Tools the model may call, read at the start of each turn. `state` is
	// undefined in the offline demo, where an extension offers none.
	tools?(state: State | undefined): readonly ExtraTool[];
	// Names this extension owns even while those tools are unavailable.
	owns_tool?(name: string): boolean;
	// After a turn that applied file changes: markdown for the reply about the
	// changed files (paths), or undefined for nothing to say. `state` is
	// undefined in the offline demo, where it is not called.
	report?(state: State): ChangeReporter;
};
