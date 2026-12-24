import type { CallToolResult, Tool } from '@earendil-works/pi-mcp';
import { expect, test } from 'vite-plus/test';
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

const client = (result: CallToolResult) => ({
	callTool: async () => result,
});

test('structured content becomes data, and the text stays what the model reads', async () => {
	const offer = mcp_tool(
		client({
			content: [{ type: 'text', text: '3' }],
			structuredContent: { total: 3 },
		}),
		tool,
		'mcp__sum__sum',
		'sum',
	);

	expect(offer.parameters).toMatchObject({ type: 'object' });
	expect(offer.outputSchema).toEqual(tool.outputSchema);

	const result = await offer.run(
		{ a: 1, b: 2 },
		new AbortController().signal,
	);

	expect(result).toEqual({ text: '3', data: { total: 3 } });
});

test('a structured result without content is its JSON, as before', async () => {
	const offer = mcp_tool(
		client({ content: [], structuredContent: { total: 3 } }),
		tool,
		'mcp__sum__sum',
		'sum',
	);

	const result = await offer.run(
		{ a: 1, b: 2 },
		new AbortController().signal,
	);

	expect(result.text).toContain('"total"');
	expect(result.data).toEqual({ total: 3 });
});

test('a tool with no output schema offers none, and a failed call returns no data', async () => {
	const bare = mcp_tool(
		client({ content: [], structuredContent: { total: 3 } }),
		{ ...tool, outputSchema: undefined },
		'mcp__sum__sum',
		'sum',
	);

	expect(bare.outputSchema).toBeUndefined();
	expect(
		(await bare.run({ a: 1, b: 2 }, new AbortController().signal)).data,
	).toEqual({ total: 3 });

	const failed = mcp_tool(
		client({
			content: [{ type: 'text', text: 'no such server' }],
			structuredContent: { total: 3 },
			isError: true,
		}),
		tool,
		'mcp__sum__sum',
		'sum',
	);

	expect(
		await failed.run({ a: 1, b: 2 }, new AbortController().signal),
	).toEqual({ text: 'no such server', is_error: true });
});
