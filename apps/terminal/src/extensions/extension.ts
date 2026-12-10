import type { Questions } from '@svarness/ask-user';
import type { ChangeReporter, ExtraTool } from '@svarness/core';
import type { SandboxSettings } from '@svarness/sandbox';
import type { Theme } from '@svarness/view';
import type { WebExtension } from '@svarness/web';
import type { TextareaRenderable } from 'opentui-svelte/core';
import type { Component } from 'svelte';
import type { Choice } from '../commands/commands.ts';
import type { ProjectTrust } from '../trust.ts';

// A slash command an extension adds. The picker, /help, the system prompt
// and the docs test read these, so an extension's commands show up without
// editing commands.ts.
export type ExtensionCommand = Choice & {
	// Choosing it from the picker types `/name ` instead of running it.
	takes_args?: boolean;
};

// What an extension command asks the app to do next.
export type ExtensionResult =
	| { kind: 'message'; text: string }
	// Opens a panel the extension returns from `panel(id)`.
	| { kind: 'panel'; panel: string }
	// `after` runs once the app has cleared the command from the composer.
	| { kind: 'done'; after?: () => void };

// What a live session lends extensions. Not given in the offline demo.
export type LiveContext = {
	// Where provider credentials are stored; an extension's own keys sit beside them.
	auth_path: string;
	// The current coordinator session, including after a switch.
	session?: () => string | undefined;
	// The workspace folder.
	cwd: string;
	// The sandbox settings (F2), read at each use. Absent in tests.
	sandbox?: () => SandboxSettings;
	// Whether to open the panel for sandboxes left over from an earlier
	// session at start (F2 Approvals), read once at start. Absent: open it.
	sandbox_prompt?: () => boolean;
	// The one question waiting for the user, shown on both screens by the
	// ask-user extension. Absent in tests.
	questions?: Questions;
	// Whether the model is offered ask_user (F2 Approvals), read each turn.
	// Absent in tests: offered.
	ask_user?: () => boolean;
	// Whether the workspace may load project files that start programs
	// (docs/trust.md). Absent in tests: not trusted.
	trust?: ProjectTrust;
	// Extension files named on the command line with -e.
	extension_files?: readonly string[];
};

// What the app lends a mounted extension.
export type ExtensionHost = {
	composer: () => TextareaRenderable | undefined;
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

// The key event extensions see, from opentui's onKeyPress and onKeyRelease.
export type ExtensionKey = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift?: boolean;
	repeated?: boolean;
	eventType?: string;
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
	// A key press or repeat while the composer has the keys. True when used.
	key?(key: ExtensionKey): boolean;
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
	commands: readonly ExtensionCommand[];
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
	// After a turn that applied file changes: markdown for the reply about the
	// changed files (paths), or undefined for nothing to say. Runs after the
	// check command. `state` is undefined in the offline demo, where it is
	// not called.
	report?(state: State): ChangeReporter;
	// Its part in the browser twin, or why it has none. Required, so an
	// extension that only works in the terminal says why.
	web:
		| { part(state: State | undefined): WebExtension }
		| { terminal_only: string };
};
