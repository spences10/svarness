import type {
	ChatModel,
	CommandRunner,
	CompactionSettings,
	ContextStore,
	ExtraTool,
	QueueModes,
	RecallPort,
	ToolHooks,
	ViewRunner,
	WidgetSource,
	WorkspaceWriter,
} from '@svarness/domain';
import type { ChangeReporter } from './turn-checks.ts';

export type ConversationOptions = {
	model: ChatModel;
	redact?: (text: string) => string;
	writer?: WorkspaceWriter;
	context?: () => ContextStore | undefined;
	sources?: WidgetSource[];
	views?: ViewRunner;
	recall?: RecallPort;
	shell?: CommandRunner;
	extra_tools?: () => readonly ExtraTool[];
	hooks?: () => ToolHooks | undefined;
	report?: ChangeReporter;
	queue_modes?: () => QueueModes;
	compaction?: () => CompactionSettings;
};
