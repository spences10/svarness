import type {
	ExtensionJson,
	ExtensionJsonObject,
	ExtensionTool,
	ExtensionToolResult,
} from './extension-api.ts';

export const workflow_advice_name = 'workflow_advice';
export const workflow_tool_name = 'workflow';

export type ExtraTool = ExtensionTool;

export type JsonValue = ExtensionJson;

export type JsonObject = ExtensionJsonObject;

export type ExtraToolResult = ExtensionToolResult;

export type ExtraToolImage = NonNullable<
	ExtraToolResult['images']
>[number];
