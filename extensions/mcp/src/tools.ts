import {
	normalizeMcpInputSchema,
	toLlmContent,
	type CallToolResult,
	type McpClient,
	type Tool,
} from '@earendil-works/pi-mcp';
import type {
	ExtensionTool,
	ExtensionToolResult,
	ExtensionJsonObject,
} from 'svarness';
import * as v from 'valibot';
import { json_object } from './config.ts';

export function call_text(result: CallToolResult): string {
	const blocks = toLlmContent(result);

	const text = blocks
		.flatMap((block) => (block.type === 'text' ? [block.text] : []))
		.join('\n');

	return text || blocks.length ? text : '(the tool returned nothing)';
}

function call_images(result: CallToolResult) {
	return toLlmContent(result).flatMap((block) =>
		block.type === 'image'
			? [{ data: block.data, mime: block.mimeType }]
			: [],
	);
}

function parameters_of(tool: Tool): ExtensionJsonObject {
	const parsed = v.safeParse(
		json_object,
		normalizeMcpInputSchema(tool.inputSchema),
	);

	return parsed.success
		? parsed.output
		: { type: 'object', properties: {} };
}

export function mcp_tool(
	client: Pick<McpClient, 'callTool'>,
	tool: Tool,
	name: string,
	server: string,
): ExtensionTool {
	return {
		name,
		description: `${tool.description ?? tool.title ?? tool.name} (MCP server ${server}).`,
		parameters: parameters_of(tool),
		async run(args, signal): Promise<ExtensionToolResult> {
			try {
				const result = await client.callTool(tool.name, args, {
					signal,
				});

				const images = call_images(result);
				const out: ExtensionToolResult = { text: call_text(result) };

				if (images.length) out.images = images;

				if (result.isError === true) out.is_error = true;

				return out;
			} catch (error) {
				return {
					text: `MCP ${server} ${tool.name} failed: ${error instanceof Error ? error.message : String(error)}`,
					is_error: true,
				};
			}
		},
	};
}
