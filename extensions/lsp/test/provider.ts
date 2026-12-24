import { appendFileSync } from 'node:fs';

// Preloaded in the CLI process. No model request leaves the test.
const calls = [
	{
		name: 'lsp_hover',
		input: { file: 'a.ts', line: 1, character: 1 },
	},
	{ name: 'write_file', input: { path: 'a.ts', contents: 'ERROR' } },
];

globalThis.fetch = async (_url, options) => {
	const request: {
		tools: { function: { name: string } }[];
		messages: { content: string }[];
	} = await new Response(options?.body).json();

	const names = request.tools
		.map((tool) => tool.function.name)
		.filter((name) => name.startsWith('lsp_'));

	const last = request.messages.at(-1)?.content;
	appendFileSync('requests', JSON.stringify({ names, last }) + '\n');

	if (!names.length && calls[0]?.name === 'lsp_hover') calls.shift();
	const call = calls.shift();

	const delta = call
		? {
				tool_calls: [
					{
						index: 0,
						id: `call_${call.name}`,
						type: 'function',
						function: {
							name: call.name,
							arguments: JSON.stringify(call.input),
						},
					},
				],
			}
		: { content: 'Done.' };

	const finish = call ? 'tool_calls' : 'stop';

	const events = [{ role: 'assistant', ...delta }, {}].map(
		(chunk, index) => {
			const choices = [
				{
					index: 0,
					delta: chunk,
					finish_reason: index ? finish : null,
				},
			];

			return `data: ${JSON.stringify({ choices })}\n\n`;
		},
	);

	return new Response(events.join('') + 'data: [DONE]\n\n', {
		headers: { 'content-type': 'text/event-stream' },
	});
};
