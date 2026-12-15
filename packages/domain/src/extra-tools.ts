import type {
	ExtensionJson,
	ExtensionJsonObject,
	ExtensionTool,
} from './extension-api.ts';

export const workflow_advice_name = 'workflow_advice';
export const workflow_tool_name = 'workflow';

// The model and the public extension API accept the same tool contract.
export type ExtraTool = ExtensionTool;

export type JsonValue = ExtensionJson;

export type JsonObject = ExtensionJsonObject;

export type ExtraToolResult = Awaited<ReturnType<ExtraTool['run']>>;

export type ExtraToolImage = NonNullable<
	ExtraToolResult['images']
>[number];
