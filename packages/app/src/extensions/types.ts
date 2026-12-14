import type { Questions } from '@svarness/ask-user';
import type { ExtraTool } from '@svarness/domain';
import type { Theme } from '@svarness/presentation';
import type { SandboxSettings } from '@svarness/sandbox';
import type { Choice } from '../commands/commands.ts';
import type { AdviceServices } from '../services.ts';
import type { ProjectTrust } from '../trust.ts';

// A slash command an extension adds. The picker, /help, the system prompt
// and the docs test read these, so an extension's commands show up without
// editing commands.ts.
export type ExtensionCommand = Choice & {
	// Choosing it from the picker types `/name ` instead of running it.
	takes_args?: boolean;
};

// What an extension command asks the app to do next.
export type ExtensionResult =
	| { kind: 'message'; text: string }
	// Opens a panel the extension returns from `panel(id)`.
	| { kind: 'panel'; panel: string }
	// `after` runs once the app has cleared the command from the composer.
	| { kind: 'done'; after?: () => void };

// An extension command's result with the panel it opens already made.
// `Panel` is what the app that draws it makes; this package does not know it.
export type ExtensionRun<Panel> =
	| Exclude<ExtensionResult, { kind: 'panel' }>
	| { kind: 'open'; panel: Panel };

// What a live session lends extensions. Not given in the offline demo.
export type LiveContext = {
	// Where provider credentials are stored; an extension's own keys sit beside them.
	auth_path: string;
	// The current coordinator session, including after a switch.
	session?: () => string | undefined;
	// The workspace folder.
	cwd: string;
	// Read-only evidence for workflow recommendations in this workspace.
	advice?: AdviceServices;
	experiment?: ExtraTool;
	// The sandbox settings (F2), read at each use. Absent in tests.
	sandbox?: () => SandboxSettings;
	// Whether to open the panel for sandboxes left over from an earlier
	// session at start (F2 Approvals), read once at start. Absent: open it.
	sandbox_prompt?: () => boolean;
	// The question waiting for the user in the ask-user extension. Absent in tests.
	questions?: Questions;
	// Whether the model is offered ask_user (F2 Approvals), read each turn.
	// Absent in tests: offered.
	ask_user?: () => boolean;
	// Whether the workspace may load project files that start programs
	// (docs/trust.md). Absent in tests: not trusted.
	trust?: ProjectTrust;
	// Extension files named on the command line with -e.
	extension_files?: readonly string[];
	add_themes?: (registered: readonly Theme[]) => void;
};

// The key event extensions see, from opentui's onKeyPress and onKeyRelease.
export type ExtensionKey = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift?: boolean;
	repeated?: boolean;
	eventType?: string;
};
