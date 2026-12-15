// The types of an extension file of your own, published as the types of
// the `svarness` package:
//
//     import type { ExtensionApi } from 'svarness';
//     export default function (svarness: ExtensionApi) { … }
//
// This file imports nothing, so the build ships it as it is
// (dist/extension.d.ts). docs/custom-extensions.md describes the API.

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

export type ExtensionQuestion = {
	title?: string;
	question: string;
	options?: readonly { label: string; description?: string }[];
	multi_select?: boolean;
	free_text?: boolean;
};

export type ExtensionSelection = {
	picked: readonly string[];
	text?: string;
};

export type ExtensionSecrets = {
	get(name: string): Promise<string | undefined>;
	set(name: string, value: string): Promise<void>;
	delete(name: string): Promise<void>;
};

// What a handler gets besides the event.
export type ExtensionContext = {
	// The workspace folder.
	cwd: string;
	// Aborts when the turn is stopped or the extension is unloaded.
	signal: AbortSignal;
	ui: {
		form(
			questions: readonly ExtensionQuestion[],
		): Promise<readonly ExtensionSelection[] | undefined>;
		// False when the user says no, dismisses the question or the turn stops.
		confirm(question: string, detail?: string): Promise<boolean>;
		// Both return undefined on dismissal or cancellation.
		select(
			question: string,
			options: readonly string[],
		): Promise<string | undefined>;
		input(question: string): Promise<string | undefined>;
		// A single masked field, never part of a form review.
		secret(question: string): Promise<string | undefined>;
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

export type FilesChangedHandler = (
	changes: { files: readonly string[] },
	ctx: ExtensionContext,
) => ExtensionAnswer<string>;

// A slash command. The name does not include the slash.
export type ExtensionSlashCommand = {
	name: string;
	description: string;
	// Choosing it in the picker types the command instead of running it.
	takes_args?: boolean;
	run(args: string, ctx: ExtensionContext): ExtensionAnswer<string>;
};

// A choice in F2, keyed within this file.
export type ExtensionSetting = {
	key: string;
	label: string;
	hint: string;
	options: readonly { value: string; label: string }[];
	default: string;
};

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
	// The terminal emulator chooses its own font.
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
	// The workspace folder, available during setup.
	readonly cwd: string;
	// Before any tool runs: `{ block: true }` stops the call and the model
	// reads the reason.
	on(event: 'tool_call', handler: ToolCallHandler): void;
	// After a tool ran: `{ text }` is what the model reads instead.
	on(event: 'tool_result', handler: ToolResultHandler): void;
	// After a turn applied file changes. Return Markdown to append to the reply.
	on(event: 'files_changed', handler: FilesChangedHandler): void;
	// Release resources on unload, failed setup or an edit check.
	on_dispose(handler: () => void): void;
	register_command(command: ExtensionSlashCommand): void;
	// Returns a function that reads the current choice.
	register_setting(setting: ExtensionSetting): () => string;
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
