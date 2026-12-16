export type ExtensionResult =
	| { kind: 'message'; text: string; after?: () => void }
	| { kind: 'done'; after?: () => void };
