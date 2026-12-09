import type {
	ChatModel,
	Checker,
	CommandRunner,
	ContextStore,
	Mode,
	RecallPort,
	ReviewRules,
	ViewRunner,
	WidgetSource,
	WorkspaceWriter,
} from './contracts.ts';
import type { CompactionSettings } from './compaction.ts';
import type { QueueModes } from './queue.svelte.ts';
import type { ExtraTool } from './extra-tools.ts';
import type { ChangeReporter } from './turn-checks.ts';

export type ConversationOptions = {
	model: ChatModel;
	writer?: WorkspaceWriter;
	checker?: Checker;
	mode?: Mode;
	// The edit mode that applies, read at each change and command. Present:
	// `mode` and approve_all() no longer loosen it. An agent follows its
	// parent's mode this way.
	mode_source?: () => Mode;
	// Read at the end of each turn, so it can follow a setting.
	check?: () => readonly string[] | undefined;
	// Read at the start of each turn, so it can follow a setting.
	context?: () => ContextStore | undefined;
	// Live sources a widget can watch. The array is read each time, so the
	// app may add a source after the conversation exists.
	sources?: WidgetSource[];
	// Runs view scripts. Absent: the model cannot build views.
	views?: ViewRunner;
	// Searches earlier sessions. Absent: the model cannot.
	recall?: RecallPort;
	// Read at the start of each turn, so it can follow a setting.
	rules?: () => ReviewRules;
	// Runs shell commands. Absent: the model cannot run commands.
	shell?: CommandRunner;
	// Tools extensions give the model. Read at the start of each turn.
	extra_tools?: () => readonly ExtraTool[];
	// After a turn that applied changes, markdown to add to the reply about
	// the changed files, as their paths.
	report?: ChangeReporter;
	// Tool rounds before a turn pauses to ask. Read at the start of each turn.
	rounds?: () => number;
	// How queued messages are delivered. Read each time one goes out.
	// Absent: steering joins all, follow-ups go one at a time.
	queue_modes?: () => QueueModes;
	// When to compact by itself. Read after each turn. Absent: never.
	compaction?: () => CompactionSettings;
};
