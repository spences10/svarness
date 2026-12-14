export const workflow_advice_name = 'workflow_advice';
export const workflow_tool_name = 'workflow';

// A tool an extension gives the model, beyond the built-in ones.
export type ExtraTool = {
	name: string;
	description: string;
	// JSON Schema of the arguments: an object type.
	parameters: JsonObject;
	// Codemode scripts can call it as tools.<name>: 'also' besides the
	// model's own call, 'only' in place of it, so it is not declared to the
	// model. Absent: only the model's own call.
	codemode?: 'also' | 'only';
	// The group the system prompt names the tool under, such as an MCP
	// server, with one line about it: a tool the model is not declared is
	// listed with how to call it, a declared one with what its group is for.
	group?: { name: string; summary: string };
	// Runs one call. `args` is what the model sent, unchecked: the tool
	// parses it. `signal` aborts when the turn is stopped. `call_id` is the
	// id of the model's call, when the caller has one.
	run(
		args: JsonObject,
		signal: AbortSignal,
		call_id?: string,
	): Promise<ExtraToolResult>;
};

export type JsonValue =
	| string
	| number
	| boolean
	| null
	| readonly JsonValue[]
	| JsonObject;

export type JsonObject = { readonly [key: string]: JsonValue };

// An image a tool sends back: base64 data and its type (`mime`, as an
// attachment names it).
export type ExtraToolImage = {
	data: string;
	mime: string;
};

export type ExtraToolResult = {
	// What the model sees.
	text: string;
	// Images the model sees after the text. A model that takes no images
	// gets a note that one was left out.
	images?: readonly ExtraToolImage[];
	is_error?: boolean;
	// Markdown the reply shows the user for this call. Absent: nothing.
	shown?: string;
};
