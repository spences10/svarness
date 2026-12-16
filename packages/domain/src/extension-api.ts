// The types of an extension file of your own, published as the types of
// the `svarness` package:
//
//     import type { ExtensionApi } from 'svarness';
//     export default function (svarness: ExtensionApi) { … }
//
// Published with its sibling sandbox declarations. No runtime imports.
// See docs/custom-extensions.md for examples.
import type { ExtensionSandboxProvider } from './extension-sandbox.js';

export type * from './extension-sandbox.js';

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

// Terminal panels contain data, never renderer objects or executable markup.
export type ExtensionPrompt = {
	title: string;
	text?: string;
	detail?: string;
	footer?: string;
	error?: string;
} & (
	| {
			kind: 'pick';
			options: readonly {
				id: string;
				label: string;
				description?: string;
			}[];
			empty?: string;
	  }
	| {
			kind: 'input' | 'secret';
			value?: string;
			placeholder?: string;
			allow_empty?: boolean;
	  }
	| { kind: 'busy' }
);

// Caret offsets count UTF-16 code units, as in String.slice().
export type ExtensionComposer = {
	text(): string;
	caret(): number;
	set(text: string, caret?: number): void;
	insert(text: string): void;
	// Show a level at the cursor until stopped or the composer loses focus.
	meter(): { update(level: number): void; stop(): void } | undefined;
};

export type ExtensionKeyEvent = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift: boolean;
	kind: 'press' | 'repeat' | 'release';
};

export type ExtensionKeyHandler = (
	event: ExtensionKeyEvent,
	ctx: ExtensionContext,
) => boolean | void;

export type ExtensionSession = {
	id(): string | undefined;
	history(): readonly { role: 'user' | 'assistant'; text: string }[];
	model(): { provider?: string; model?: string; thinking?: string };
	agents?: {
		list(): readonly {
			name: string;
			status: string;
			latest_status?: string;
		}[];
		spawn(input: {
			name: string;
			task: string;
			model?: string;
			thinking?: string;
			workspace?: string;
			tools?: readonly string[];
		}): Promise<string>;
		send(to: string, message: string): Promise<string>;
		wait(
			names?: readonly string[],
			timeout_seconds?: number,
		): Promise<string>;
		stop(name: string): Promise<string>;
		read(id: string): Promise<string>;
	};
	peers?: {
		list(): Promise<string>;
		send(to: string, text: string): Promise<string>;
		inbox(): Promise<string>;
	};
	workflow?: {
		advice(case_name?: string): Promise<string>;
		replay(
			input: {
				action: 'inspect' | 'verify' | 'preview';
			} & ExtensionJsonObject,
		): Promise<string>;
	};
};

// What a handler gets besides the event.
export type ExtensionContext = {
	// The workspace folder.
	cwd: string;
	// Aborts when the turn is stopped or the extension is unloaded.
	signal: AbortSignal;
	readonly secrets: ExtensionSecrets;
	// Available in a user-invoked slash command, not model tool hooks.
	readonly session?: ExtensionSession;
	readonly composer?: ExtensionComposer;
	// A single turn in the same idle main chat. Not stored in history.
	readonly audio?: {
		send(wav: Uint8Array, text?: string): Promise<void>;
	};
	set_status(text: string): void;
	// Schedule work once the submitted slash command leaves the draft.
	after_command(callback: () => void): void;
	ui: {
		panel(
			prompt: ExtensionPrompt,
			signal?: AbortSignal,
		): Promise<string | undefined>;
		open_agents(name?: string): void;
		form(
			questions: readonly ExtensionQuestion[],
			options?: { queue?: boolean },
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
	// Wait for a running turn before executing this command.
	changes?: boolean;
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
	// By default the model calls the tool directly. 'also' exposes it to
	// scripts too, 'only' makes it available exclusively in codemode.
	codemode?: 'also' | 'only';
	// The prompt groups related tools (e.g. one MCP server) under this name.
	group?: { name: string; summary: string };
	// Runs one call. `args` is what the model sent, unchecked. `signal`
	// aborts when the turn is stopped. `text` goes back to the model.
	run(
		args: ExtensionJsonObject,
		signal: AbortSignal,
		call_id?: string,
	): Promise<{
		text: string;
		is_error?: boolean;
		// Optional Markdown shown in the reply, not sent back to the model.
		shown?: string;
		// Base64 data sent to models that support image input.
		images?: readonly { data: string; mime: string }[];
	}>;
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
	readonly config_dir: string;
	// A tool may prompt the user without access to command-only session actions.
	ui(signal: AbortSignal): ExtensionContext['ui'];
	on(
		event: 'ready',
		handler: (ctx: ExtensionContext) => void | Promise<void>,
	): void;
	on(event: 'blur', handler: () => void): void;
	trusted(): boolean;
	request_trust(why: string): void;
	notify(text: string): void;
	on(
		event: 'project_trust',
		handler: (trusted: boolean) => void,
	): void;
	// Return true synchronously to consume a composer key.
	on(event: 'key', handler: ExtensionKeyHandler): void;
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
	// Replace directly registered tools, even after setup. Sources stay registered.
	register_tools(tools: readonly ExtensionTool[]): void;
	// Reserve names at setup. Read the current tools when a turn starts.
	register_tool_source(
		names: readonly string[],
		read: () => readonly ExtensionTool[],
	): void;
	register_sandbox_provider(entry: ExtensionSandboxProvider): void;
	register_theme(theme: ExtensionTheme): void;
	// During setup, add a skills directory relative to the entry file or by absolute path.
	register_skills(path: string): void;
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
