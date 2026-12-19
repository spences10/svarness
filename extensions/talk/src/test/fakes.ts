import type { ExtensionSecrets } from 'svarness';

export function memory_secrets(
	initial: Record<string, string> = {},
): ExtensionSecrets & { values: Map<string, string> } {
	const values = new Map(Object.entries(initial));

	return {
		values,
		get: async (name) => values.get(name),
		set: async (name, value) => void values.set(name, value),
		delete: async (name) => void values.delete(name),
	};
}
