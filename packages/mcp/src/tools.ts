import type {
	ExtraTool,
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
import { json_object } from './config';

// What the model reads for a result: text blocks joined, and a short
// placeholder for an image, which the harness does not pass on yet.
export function call_text(result: CallToolResult): string {
	const parts = toLlmContent(result).map((block) =>
		block.type === 'text'
			? block.text
			: `[image ${block.mimeType}: not shown]`,
	);

	return parts.join('\n') || '(the tool returned nothing)';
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

				return result.isError === true
					? { text: call_text(result), is_error: true }
					: { text: call_text(result) };
			} catch (error) {
				return {
					text: `MCP ${server} ${tool.name} failed: ${error instanceof Error ? error.message : String(error)}`,
					is_error: true,
				};
			}
		},
	};
}
