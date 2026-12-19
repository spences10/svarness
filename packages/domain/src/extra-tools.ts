import type {
	ExtensionJson,
	ExtensionJsonObject,
	ExtensionTool,
	ExtensionToolResult,
} from './harness-api.ts';

export type ExtraTool = ExtensionTool;

export type JsonValue = ExtensionJson;

export type JsonObject = ExtensionJsonObject;

export type ExtraToolResult = ExtensionToolResult;

export type ExtraToolImage = NonNullable<
	ExtraToolResult['images']
>[number];
