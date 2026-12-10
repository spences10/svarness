import type { Decision } from './command-run.ts';
import { review_tool_call } from './tool-review.ts';
import type { ChatMessage, Mode, ReviewRules } from './contracts.ts';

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
	// Present: in ask mode a call waits for the user's review, as a shell
	// command does. Returns why the call is reviewed, shown to the user, or
	// nothing when this call is harmless and runs at once.
	review?(args: JsonObject): string | undefined;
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

// How a reply reviews the calls of tools that ask for it: the edit mode
// now, and the user's decision once one is waiting. In a sandbox nothing
// waits for review, whatever the mode.
export type ToolReviewPort = {
	rules?: ReviewRules;
	mode: () => Mode;
	wait: () => Promise<Decision>;
};

// An extension's tools as one reply offers them: what a call shows the user
// is added to the reply's text, if the reply is still running, and a call
// the tool asks to have reviewed waits for the user in ask mode.
export function reply_tools(
	tools: readonly ExtraTool[],
	reply: () => ChatMessage,
	live: () => boolean,
	review?: ToolReviewPort,
): ExtraTool[] {
	return tools.map((tool) => ({
		...tool,
		async run(args, signal, call_id) {
			const reason =
				review &&
				!review.rules?.sandbox &&
				!review.rules?.tools_unreviewed &&
				review.mode() === 'ask'
					? tool.review?.(args)
					: undefined;

			const waiting = reason
				? await review_tool_call({
						reply: reply(),
						name: tool.name,
						args,
						reason,
						signal,
						wait: review!.wait,
					})
				: undefined;

			if (waiting?.declined) return waiting.declined;

			let result: ExtraToolResult;

			try {
				result = await tool.run(args, signal, call_id);
			} catch (error) {
				waiting?.finish({
					text:
						error instanceof Error ? error.message : String(error),
					is_error: true,
				});
				throw error;
			}

			waiting?.finish(result);
			const shown = result.shown?.trim();

			if (shown && live() && !signal.aborted)
				reply().text += `\n\n${shown}\n\n`;

			return result;
		},
	}));
}
