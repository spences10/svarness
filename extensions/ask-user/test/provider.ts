import assert from 'node:assert/strict';

// Preload only in a scratch CLI. Return a single scripted model turn offline.
globalThis.fetch = async (_url, options) => {
	const request: {
		tools: { function: { name: string } }[];
		messages: { role: string; content: string }[];
	} = await new Response(options?.body).json();

	const offered = request.tools.filter(
		(tool) => tool.function.name === 'ask_user',
	);

	const last = request.messages.at(-1);
	const expected = process.env.EXPECT_ASK === 'on';
	assert.equal(offered.length, expected ? 1 : 0);

	const ask = expected && last?.role !== 'tool';

	const question = {
		question: 'Which package?',
		options: [{ label: 'core' }, { label: 'web' }],
	};

	const delta = ask
		? {
				tool_calls: [
					{
						index: 0,
						id: 'question',
						type: 'function',
						function: {
							name: 'ask_user',
							arguments: JSON.stringify(question),
						},
					},
				],
			}
		: {
				content: expected ? last?.content : 'No model question tool.',
			};

	const finish = ask ? 'tool_calls' : 'stop';

	const chunk = JSON.stringify({
		choices: [{ index: 0, delta, finish_reason: finish }],
	});

	return new Response(`data: ${chunk}\n\ndata: [DONE]\n\n`, {
		headers: { 'content-type': 'text/event-stream' },
	});
};
