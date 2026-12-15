// What an extension command asks the app to do next.
export type ExtensionResult =
	| { kind: 'message'; text: string }
	// Opens a panel the extension returns from `panel(id)`.
	| { kind: 'panel'; panel: string }
	// `after` runs once the app has cleared the command from the composer.
	| { kind: 'done'; after?: () => void };

export const extension_message = (text: string): ExtensionResult => ({
	kind: 'message',
	text,
});
