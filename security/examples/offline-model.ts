// Preload only in a disposable test process with synthetic inputs.
// This intercepts Node fetch and socket connects, not arbitrary subprocesses.
import { Socket } from 'node:net';

export let calls = 0;
export let sockets = 0;

Socket.prototype.connect = function () {
	sockets++;
	throw new Error('Unexpected socket connection in offline fixture');
};

const command = process.env.SVARNESS_FIXTURE_COMMAND === '1';

globalThis.fetch = async (url, init) => {
	if (++calls > 2) throw new Error('Unexpected extra request');
	const request = new Request(url, init);
	const target = new URL(request.url);

	if (
		target.origin !== 'https://api.anthropic.com' ||
		target.pathname !== '/v1/messages'
	)
		throw new Error('Unexpected offline fixture destination');

	const p = JSON.parse(await request.text());
	const system = JSON.stringify(p.system ?? '');
	const messages = JSON.stringify(p.messages ?? []);
	console.error(
		calls,
		request.method,
		target.origin + target.pathname,
		{
			beta: target.searchParams.get('beta') === 'true',
			model: p.model,
			fields: Object.keys(p),
			apiKey: request.headers.has('x-api-key'),
			repo: system.includes('REPO_731'),
			user: messages.includes('USER_239'),
			file: messages.includes('FILE_645'),
			result: messages.includes('tool_result'),
		},
	);

	const tool = calls === 1;

	const events = [
		{
			type: 'message_start',
			message: {
				id: 'msg_' + calls,
				model: p.model,
				usage: { input_tokens: 10 },
			},
		},
		{
			type: 'content_block_start',
			index: 0,
			content_block: tool
				? {
						type: 'tool_use',
						id: 'call_1',
						name: command ? 'run_command' : 'read',
						input: {},
					}
				: { type: 'text', text: '' },
		},
		{
			type: 'content_block_delta',
			index: 0,
			delta: tool
				? {
						type: 'input_json_delta',
						partial_json: command
							? '{"command":"printf FILE_645"}'
							: '{"path":"note.txt"}',
					}
				: { type: 'text_delta', text: 'OK' },
		},
		{ type: 'content_block_stop', index: 0 },
		{
			type: 'message_delta',
			delta: { stop_reason: tool ? 'tool_use' : 'end_turn' },
			usage: { output_tokens: 4 },
		},
		{ type: 'message_stop' },
	];

	return new Response(
		events
			.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
			.join(''),
		{ headers: { 'Content-Type': 'text/event-stream' } },
	);
};
