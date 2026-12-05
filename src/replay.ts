export type Edit = { path: string; patch: string };
export type ReplayEvent = { text: string } | { edit: Edit };

// A recording, not a model or a tool executor.
export async function* replay(): AsyncGenerator<ReplayEvent> {
	const path = 'src/greet.ts';
	yield { text: 'I found the greeting helper. It returns a fixed string.\n' };
	await Bun.sleep(350);
	yield { edit: { path, patch: [
		`--- a/${path}`, `+++ b/${path}`, '@@ -1,3 +1,3 @@',
		' export function greet(name: string) {',
		'-  return "Hello";', '+  return `Hello, ${name}!`;', ' }',
	].join('\n') } };
	for (const paragraph of [
		'The proposed change uses the name passed by the caller.',
		'There is no change to the function signature.',
		'Example input: greet("Ada").',
		'Expected output: Hello, Ada!',
		'The diff above is a fixture. No files were touched.',
	]) {
		for (const word of paragraph.split(' ')) {
			await Bun.sleep(100);
			yield { text: word + ' ' };
		}
		yield { text: '\n' };
	}
}
