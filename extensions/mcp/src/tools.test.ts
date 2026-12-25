import { expect, test } from 'vite-plus/test';
import type { CallToolResult, Tool } from './client.ts';
import { mcp_tool } from './tools.ts';

const tool: Tool = {
	name: 'sum',
	title: 'Sum',
	description: 'Adds two numbers.',
	inputSchema: {
		type: 'object',
		properties: { a: { type: 'number' }, b: { type: 'number' } },
		required: ['a', 'b'],
	},
	outputSchema: {
		type: 'object',
		properties: { total: { type: 'number' } },
		required: ['total'],
	},
};

const offer = (result: CallToolResult, spec = tool) =>
	mcp_tool(
		{ call_tool: async () => result },
		spec,
		'mcp__sum__sum',
		'sum',
	);

const signal = new AbortController().signal;
const args = { a: 1, b: 2 };

test('structured content becomes data, and the text stays what the model reads', async () => {
	const sum = offer({
		content: [{ type: 'text', text: '3' }],
		structuredContent: { total: 3 },
	});

	expect(sum.parameters).toEqual(tool.inputSchema);
	expect(sum.outputSchema).toEqual(tool.outputSchema);
	expect(await sum.run(args, signal)).toEqual({
		text: '3',
		data: { total: 3 },
	});
});

test.each([
	{ data: { total: 3 }, text: '{\n  "total": 3\n}' },
	{ data: [1, 2], text: '[\n  1,\n  2\n]' },
	{ data: null, text: 'null' },
])(
	'without blocks or an output schema, $data supplies both JSON text and data',
	async ({ data, text }) => {
		const bare = offer(
			{ content: [], structuredContent: data },
			{ ...tool, outputSchema: undefined },
		);

		expect(bare.outputSchema).toBeUndefined();
		expect(await bare.run(args, signal)).toEqual({ text, data });
	},
);

test('an empty text block is not a missing result', async () => {
	const empty = offer({ content: [{ type: 'text', text: '' }] });
	const missing = offer({ content: [] });

	expect(await empty.run(args, signal)).toEqual({ text: '' });
	expect(await missing.run(args, signal)).toEqual({
		text: '(the tool returned nothing)',
	});
});

test('embedded resources yield text, images or placeholders in content order', async () => {
	const mixed = offer({
		content: [
			{ type: 'resource', resource: { uri: 'doc:x', text: 'hello' } },
			{
				type: 'resource',
				resource: {
					uri: 'pic:y',
					blob: 'YQ==',
					mimeType: 'image/png',
				},
			},
			{ type: 'resource', resource: { uri: 'doc:z', blob: 'Yg==' } },
			{ type: 'audio', mimeType: 'audio/wav', data: 'Yw==' },
			{ type: 'resource_link', name: 'page', uri: 'doc:p' },
			{ type: 'other' },
		],
	});

	expect(await mixed.run(args, signal)).toEqual({
		text: [
			'hello',
			'[binary resource doc:z (unknown type) omitted]',
			'[audio audio/wav omitted]',
			'page: doc:p',
			'[unsupported MCP content other]',
		].join('\n'),
		images: [{ data: 'YQ==', mime: 'image/png' }],
	});
});

test('a failed call returns no data', async () => {
	const failed = offer({
		content: [{ type: 'text', text: 'no such server' }],
		structuredContent: { total: 3 },
		isError: true,
	});

	expect(await failed.run(args, signal)).toEqual({
		text: 'no such server',
		is_error: true,
	});
});
