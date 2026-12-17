import type { ExtensionApi, ExtensionTool } from 'svarness';
import { expect, test } from 'vite-plus/test';
import register_questions from './extension.ts';

test('the advertised limits for single and grouped choices come from the host form', () => {
	let read!: () => readonly ExtensionTool[];
	const form = { max_options: 5, max_questions: 3 };

	// SAFETY: reading the tool schema needs only the limits, not a running form.
	register_questions({
		interactive: true,
		helpers: { form },
		register_tool_source(names, source) {
			expect(names).toEqual(['ask_user']);
			read = source;
		},
	} as ExtensionApi);

	const [tool] = read();
	expect(tool.description).toContain(`2 to ${form.max_questions}`);
	const options = { maxItems: form.max_options };
	expect(tool.parameters).toMatchObject({
		properties: {
			options,
			questions: {
				maxItems: form.max_questions,
				items: { properties: { options } },
			},
		},
	});
});
