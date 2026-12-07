import type { Component } from 'svelte';

// The page's half of an extension, mounted in the composer. Its server half
// is a WebExtension the terminal passes to start_web, under /ext/<id>/.

// What the composer lends an extension.
export type ComposerHost = {
	text: () => string;
	caret: () => number;
	// Replaces the draft and puts the caret at `caret`.
	set: (text: string, caret: number) => void;
	// Shows a message the way the page shows other errors.
	report: (message: string) => void;
};

// A button beside the composer.
export type ComposerButton = {
	label: string;
	// The tooltip: what pressing it does.
	title: string;
	press: () => void;
};

// A form the composer shows above its field, with the extension's own props.
// Made with client_form, which checks the props against the component.
export type ClientForm = {
	// A new key is a new form, with its state reset.
	key: string | number;
	component: Component<object>;
	props: object;
};

export function client_form<P extends object>(
	component: Component<P>,
	key: string | number,
	props: NoInfer<P>,
): ClientForm {
	// SAFETY: the composer renders it with `props`, which is P.
	return { key, component: component as Component<object>, props };
}

export type MountedClientExtension = {
	// Runs once the page is in a browser, not while rendering on the server.
	start?(): void;
	// A key down or up in the composer. True when used, so it is not typed.
	key?(event: KeyboardEvent): boolean;
	// What the composer shows while the extension is busy; empty otherwise.
	title?(): string;
	// Its form, when it has something to ask now.
	form?(): ClientForm | undefined;
	// Its button, when it offers one now.
	button?(): ComposerButton | undefined;
	dispose?(): void;
};

export type ClientExtension = {
	// The same id as its server half.
	id: string;
	mount(host: ComposerHost): MountedClientExtension;
};
