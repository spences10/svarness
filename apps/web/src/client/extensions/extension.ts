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

export type MountedClientExtension = {
	// Runs once the page is in a browser, not while rendering on the server.
	start?(): void;
	// A key down or up in the composer. True when used, so it is not typed.
	key?(event: KeyboardEvent): boolean;
	// What the composer shows while the extension is busy; empty otherwise.
	title?(): string;
	// Its button, when it offers one now.
	button?(): ComposerButton | undefined;
	dispose?(): void;
};

export type ClientExtension = {
	// The same id as its server half.
	id: string;
	mount(host: ComposerHost): MountedClientExtension;
};
