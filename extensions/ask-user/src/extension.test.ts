import type { ExtensionApi, ExtensionTool } from 'svarness';
import { expect, test } from 'vite-plus/test';
import register_questions from './extension.ts';

const form = { max_options: 5, max_questions: 3 };

function registered(interactive: boolean) {
	const tools: ExtensionTool[] = [];

	// Only registration runs here; the form isn't opened.
	register_questions({
		interactive,
		helpers: { form },
		register_tool(tool) {
			if (tool.run) tools.push(tool);
		},
	} as ExtensionApi);

	return tools;
}

test('print sessions do not offer questions', () => {
	expect(registered(false)).toEqual([]);
});

test('the advertised limits for single and grouped choices come from the host form', () => {
	const [tool] = registered(true);
	expect(tool.name).toBe('ask_user');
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
