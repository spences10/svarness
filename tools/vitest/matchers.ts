// The few matchers the tests use that Vitest lacks and Bun had.
// Loaded by every test project (setupFiles in projects.ts); the
// declaration below types them for the tests.
import { expect } from 'vite-plus/test';

declare module 'vitest' {
	interface Assertion {
		toStartWith(prefix: string): void;
		toEndWith(suffix: string): void;
	}

	interface AsymmetricMatchersContaining {
		toStartWith(prefix: string): void;
		toEndWith(suffix: string): void;
	}
}

expect.extend({
	toStartWith(received: string, prefix: string) {
		return {
			pass: received.startsWith(prefix),
			message: () =>
				`expected ${JSON.stringify(received)} to start with ${JSON.stringify(prefix)}`,
		};
	},
	toEndWith(received: string, suffix: string) {
		return {
			pass: received.endsWith(suffix),
			message: () =>
				`expected ${JSON.stringify(received)} to end with ${JSON.stringify(suffix)}`,
		};
	},
});
