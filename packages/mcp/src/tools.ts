import type {
	ExtraTool,
	ExtraToolImage,
	ExtraToolResult,
	JsonObject,
} from '@svarness/core';
import {
	normalizeMcpInputSchema,
	toLlmContent,
	type CallToolResult,
	type McpClient,
	type Tool,
} from '@earendil-works/pi-mcp';
import * as v from 'valibot';
import { json_object } from './config.ts';

// What the model reads for a result: the text blocks joined. An image
// is sent as an image (`call_images`), not as text.
export function call_text(result: CallToolResult): string {
	const blocks = toLlmContent(result);

	const text = blocks
		.flatMap((block) => (block.type === 'text' ? [block.text] : []))
		.join('\n');

	return text || blocks.length ? text : '(the tool returned nothing)';
}

// The images of a result, in pi-ai's `ImageContent` shape.
function call_images(result: CallToolResult): ExtraToolImage[] {
	return toLlmContent(result).flatMap((block) =>
		block.type === 'image'
			? [{ data: block.data, mime: block.mimeType }]
			: [],
	);
}

// The schema the model is given: an object with properties, as providers
// require. A schema that is not plain JSON becomes an empty one.
function parameters_of(tool: Tool): JsonObject {
	const parsed = v.safeParse(
		json_object,
		normalizeMcpInputSchema(tool.inputSchema),
	);

	return parsed.success
		? parsed.output
		: { type: 'object', properties: {} };
}

// One MCP tool as a tool the model can call under `name`.
export function mcp_tool(
	client: Pick<McpClient, 'callTool'>,
	tool: Tool,
	name: string,
	server: string,
): ExtraTool {
	return {
		name,
		description: `${tool.description ?? tool.title ?? tool.name} (MCP server ${server}). In ask mode the user reviews each call first, unless the server marks the tool read-only.`,
		parameters: parameters_of(tool),
		// A tool the server marks read-only runs without review.
		review: () =>
			tool.annotations?.readOnlyHint === true
				? undefined
				: `MCP server ${server} does not mark ${tool.name} read-only`,
		async run(args, signal): Promise<ExtraToolResult> {
			try {
				const result = await client.callTool(tool.name, args, {
					signal,
				});

				const images = call_images(result);
				const out: ExtraToolResult = { text: call_text(result) };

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
