import {
	normalizeMcpInputSchema,
	toLlmContent,
	type CallToolResult,
	type McpClient,
	type Tool,
} from '@earendil-works/pi-mcp';
import type {
	ExtensionJson,
	ExtensionJsonObject,
	ExtensionTool,
	ExtensionToolResult,
} from 'svarness';
import * as v from 'valibot';
import { error_text, json_object, json_value } from './config.ts';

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

// A server states the shape of `structuredContent` here, and may not state
// one at all.
function output_schema_of(tool: Tool): ExtensionJsonObject | undefined {
	if (!tool.outputSchema) return;

	const parsed = v.safeParse(json_object, tool.outputSchema);

	return parsed.success ? parsed.output : undefined;
}

// Structured content is any JSON value, including an array or `null`.
function structured(result: CallToolResult): ExtensionJson | undefined {
	const parsed = v.safeParse(json_value, result.structuredContent);

	return parsed.success ? parsed.output : undefined;
}

export function mcp_tool(
	client: Pick<McpClient, 'callTool'>,
	tool: Tool,
	name: string,
	server: string,
): ExtensionTool {
	const outputSchema = output_schema_of(tool);

	return {
		name,
		description: `${tool.description ?? tool.title ?? tool.name} (MCP server ${server}).`,
		parameters: parameters_of(tool),
		...(outputSchema ? { outputSchema } : {}),
		async run(args, signal): Promise<ExtensionToolResult> {
			try {
				const result = await client.callTool(tool.name, args, {
					signal,
				});

				const images = call_images(result);
				const out: ExtensionToolResult = { text: call_text(result) };

				if (images.length) out.images = images;

				if (result.isError === true) out.is_error = true;
				else {
					const data = structured(result);

					if (data !== undefined) out.data = data;
				}

				return out;
			} catch (error) {
				return {
					text: `MCP ${server} ${tool.name} failed: ${error_text(error)}`,
					is_error: true,
				};
			}
		},
	};
}
