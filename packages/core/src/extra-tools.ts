import type { ChatMessage } from './contracts';

// A tool an extension gives the model, beyond the built-in ones.
export type ExtraTool = {
	name: string;
	description: string;
	// JSON Schema of the arguments: an object type.
	parameters: JsonObject;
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

export type ExtraToolResult = {
	// What the model sees.
	text: string;
	is_error?: boolean;
	// Markdown the reply shows the user for this call. Absent: nothing.
	shown?: string;
};

// An extension's tools as one reply offers them: what a call shows the user
// is added to the reply's text, if the reply is still running.
export function reply_tools(
	tools: readonly ExtraTool[],
	reply: () => ChatMessage,
	live: () => boolean,
): ExtraTool[] {
	return tools.map((tool) => ({
		...tool,
		async run(args, signal, call_id) {
			const result = await tool.run(args, signal, call_id);
			const shown = result.shown?.trim();

			if (shown && live() && !signal.aborted)
				reply().text += `\n\n${shown}\n\n`;

			return result;
		},
	}));
}
