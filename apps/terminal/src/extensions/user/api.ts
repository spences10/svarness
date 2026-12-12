// The types of an extension file of your own, published as the types of
// the `svarness` package:
//
//     import type { ExtensionApi } from 'svarness';
//     export default function (svarness: ExtensionApi) { … }
//
// This file imports nothing, so the build ships it as it is
// (dist/extension.d.ts). docs/extensions.md describes the API.

// Any JSON value.
export type ExtensionJson =
	| string
	| number
	| boolean
	| null
	| readonly ExtensionJson[]
	| ExtensionJsonObject;

export type ExtensionJsonObject = {
	readonly [key: string]: ExtensionJson;
};

// A tool call: any tool, built-in ones included.
export type ExtensionToolCall = {
	name: string;
	// What the model sent, unchecked.
	input: ExtensionJsonObject;
};

// What a handler gets besides the event.
export type ExtensionContext = {
	// The workspace folder.
	cwd: string;
	// Aborts when the turn is stopped.
	signal: AbortSignal;
	ui: {
		// Asks the user yes or no, on both screens. False when they say no,
		// dismiss it, or the turn stops.
		confirm(question: string, detail?: string): Promise<boolean>;
		// Shows a line under the composer.
		notify(text: string): void;
	};
};

// What a handler may return: an answer, or nothing, now or later.
export type ExtensionAnswer<T> = T | void | Promise<T | void>;

export type ToolCallHandler = (
	call: ExtensionToolCall,
	ctx: ExtensionContext,
) => ExtensionAnswer<{ block: true; reason?: string }>;

export type ToolResultHandler = (
	result: ExtensionToolCall & { text: string; is_error: boolean },
	ctx: ExtensionContext,
) => ExtensionAnswer<{ text: string }>;

// A tool the model may call.
export type ExtensionTool = {
	name: string;
	description: string;
	// JSON Schema of the arguments: an object type.
	parameters: ExtensionJsonObject;
	// Runs one call. `args` is what the model sent, unchecked. `signal`
	// aborts when the turn is stopped. `text` goes back to the model.
	run(
		args: ExtensionJsonObject,
		signal: AbortSignal,
	): Promise<{ text: string; is_error?: boolean }>;
};

type ExtensionSyntaxToken =
	| 'keyword'
	| 'string'
	| 'number'
	| 'comment'
	| 'function'
	| 'type'
	| 'punctuation'
	| 'operator'
	| 'variable';

// Fields not supplied by the extension come from a built-in theme.
export type ExtensionTheme = {
	name: string;
	base?: string;
	background?: string;
	surface?: string;
	text?: string;
	muted?: string;
	accent?: string;
	border?: string;
	success?: string;
	warning?: string;
	danger?: string;
	user?: string;
	syntax?: Partial<Record<ExtensionSyntaxToken, string>>;
	styles?: Partial<
		Record<ExtensionSyntaxToken, { bold?: boolean; italic?: boolean }>
	>;
	// Browser twin only. The terminal emulator chooses its own font.
	typography?: {
		family?: string;
		ligatures?: boolean;
		weight?: number;
	};
	markup?: Partial<
		Record<'link' | 'list' | 'quote' | 'code', string>
	>;
};

// What an extension's default export is called with.
export type ExtensionApi = {
	// Before any tool runs: `{ block: true }` stops the call and the model
	// reads the reason.
	on(event: 'tool_call', handler: ToolCallHandler): void;
	// After a tool ran: `{ text }` is what the model reads instead.
	on(event: 'tool_result', handler: ToolResultHandler): void;
	register_tool(tool: ExtensionTool): void;
	register_theme(theme: ExtensionTheme): void;
	// Small things an extension needs often, and detectors svarness ships
	// and does not use itself.
	helpers: {
		// An argument as text: the value when it is a string, otherwise ''.
		text(value: ExtensionJson | undefined): string;
		// The text with likely secrets replaced by [REDACTED:…] markers.
		redact(text: string): string;
		// Why a shell command may destroy work Git cannot restore, when run
		// in `cwd`; undefined when it is not destructive.
		destructive(
			command: string,
			cwd: string,
		): Promise<string | undefined>;
	};
};
