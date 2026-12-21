import type {
	ExtensionJson,
	ExtensionJsonObject,
} from './harness-api/index.js';

export type ExtensionToolResult = {
	text: string;
	is_error?: boolean;
	shown?: string;
	images?: readonly { data: string; mime: string }[];
};

export type ToolOutcome = Required<
	Pick<ExtensionToolResult, 'text' | 'is_error'>
>;

export type ExtensionTool = {
	name: string;
	label?: string;
	expandable?: boolean;
	description: string;
	parameters: ExtensionJsonObject;
	codemode?: 'also' | 'only';
	inherit?: boolean;
	group?: { name: string; summary: string };
	/** The host checks each call against `parameters` before `run` and answers a call that does not match. */
	checked?: boolean;
	/** Throw to decline a command's call before hooks or execution. */
	check_command?(input: ExtensionJsonObject): void;
	run(
		args: ExtensionJsonObject,
		signal: AbortSignal,
		call_id?: string,
	): Promise<ExtensionToolResult>;
};

type SchemaValue<S> = S extends { enum: readonly (infer E)[] }
	? E
	: S extends { type: 'string' }
		? string
		: S extends { type: 'number' | 'integer' }
			? number
			: S extends { type: 'boolean' }
				? boolean
				: S extends { type: 'array'; items: infer I }
					? SchemaValue<I>[]
					: S extends { type: 'object' }
						? ExtensionToolArguments<S>
						: ExtensionJson;

/** The argument types a JSON Schema object written `as const` describes. */
export type ExtensionToolArguments<S> = S extends {
	properties: infer P;
}
	? S extends { required: readonly (infer R)[] }
		? {
				-readonly [
					K in keyof P as K extends R ? K : never
				]: SchemaValue<P[K]>;
			} & {
				-readonly [
					K in keyof P as K extends R ? never : K
				]?: SchemaValue<P[K]>;
			}
		: { -readonly [K in keyof P]?: SchemaValue<P[K]> }
	: ExtensionJsonObject;

/** A tool whose `run` receives arguments the host has checked against `parameters`. */
export type ExtensionCheckedTool<S extends ExtensionJsonObject> =
	Omit<ExtensionTool, 'parameters' | 'checked' | 'run'> & {
		parameters: S;
		checked: true;
		run(
			args: ExtensionToolArguments<S>,
			signal: AbortSignal,
			call_id?: string,
		): Promise<ExtensionToolResult>;
	};

export type ExtraTool = ExtensionTool;

export type JsonValue = ExtensionJson;

export type JsonObject = ExtensionJsonObject;

export type ExtraToolResult = ExtensionToolResult;

export type ExtraToolImage = NonNullable<
	ExtraToolResult['images']
>[number];
