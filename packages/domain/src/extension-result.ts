// The terminal clears the submitted command before running `after`.
export type ExtensionResult =
	| { kind: 'message'; text: string; after?: () => void }
	| { kind: 'done'; after?: () => void };
