import type { TitleSource } from '@svarness/history';
import type { ModelAccess } from '@svarness/model';
import type { ModelUsage } from '@svarness/telemetry';
import type { AgentArchive, EndedAgent } from '@svarness/view';
import type { StorageServices } from './storage.ts';
import type { ProjectTrust } from './trust.ts';

// Providers, models and sign-ins from pi's model layer. Secrets never
// leave it: callers see provider ids, names and where a credential is from.
export type ModelServices = Pick<
	ModelAccess,
	| 'auth_path'
	| 'auth_error'
	| 'providers'
	| 'provider_name'
	| 'models'
	| 'model'
	| 'configured'
	| 'stored'
	| 'login'
	| 'logout'
>;

// Terminal actions; the view never opens the database or evaluates code itself.
import type {
	AgentInfo,
	ContextBreakdown,
	ImageAttachment,
	ObservabilityReports,
	SessionTrace,
	TraceSpanDetail,
	UsageScope,
	UsageSummary,
} from '@svarness/core';

export type AppServices = {
	// The workspace folder the session runs in.
	workspace: string;
	list_sessions(query?: string): readonly {
		id: string;
		title: string;
		updated: number;
		// Set for a branch: the session it was forked from, and the 0-based turn.
		parent_id: string | null;
		parent_turn: number | null;
	}[];
	// The session the conversation is in now.
	current_session(): string;
	// The current session's name and where it came from; absent until the
	// session is saved or named.
	// The current session's title, or '' before it has one. Reactive: it
	// follows /name, automatic naming and a change of session.
	session_name?(): string;
	// The most recent failed session save, until the next successful save.
	save_error?(): string | undefined;
	flush_session?(): void;
	peer_notice?(): string;
	session_title(): { title: string; source: TitleSource } | undefined;
	// Names the current session, so later saves keep the name. Returns the name
	// as stored, which is trimmed and capped.
	rename_session(title: string): string;
	// A conversation-only fork before turn `turn_index`: switches to a new
	// session holding the messages before it. Returns that turn's text and images as a draft.
	branch_session(turn_index: number): {
		draft: string;
		images: ImageAttachment[];
	};
	resume_session(id: string): void;
	// The saved agent session's coordinator, not the source of a branch.
	agent_parent?(): string | undefined;
	saved_agent_name?(): string | undefined;
	// The resumed session's agents, ended and read-only. Absent in the demo.
	ended_agents?(): readonly EndedAgent[];
	agent_archive?: AgentArchive;
	new_session(): void;
	list_files(
		directory: string,
		signal?: AbortSignal,
	): Promise<{ entries: string[]; omitted: boolean }>;
	// The context files and skills the model gets. Absent in the offline demo.
	agent_info?(): AgentInfo;
	// The workspace's project trust, for /trust. Absent in the offline demo.
	trust?: ProjectTrust;
	// What filled the last request's context, scaled to its real size. Absent
	// in the offline demo, and before the first request.
	context_breakdown?(): ContextBreakdown | undefined;
	// Text for transcript links and explicit previews on either screen.
	read_file(path: string, signal?: AbortSignal): Promise<string>;
	// Starts the browser twin on first use and returns its private URL.
	web(): Promise<string>;
	// Separate, read-only observability dashboard. Never starts the browser twin.
	dashboard?(): Promise<string>;
	dashboard_url?(): string | undefined;
	// Desktop helpers; false when no opener/clipboard tool is available.
	open_url(url: string): Promise<boolean>;
	copy_text(text: string): Promise<boolean>;
	read_clipboard(): Promise<string | undefined>;
	usage(scope: UsageScope): UsageSummary;
	// The current session, including its agents and side requests.
	usage_models?(): ModelUsage[];
	// The database's size and row counts, and compacting it, for /storage.
	// Absent in the offline demo.
	storage?: StorageServices;
	// Aggregates over the observability log, for the browser twin and the
	// terminal's own views. Absent when it is not recorded.
	observability?: ObservabilityReports;
	// The observability log's trace of a session of any workspace (the
	// current one without an id), and one of its spans. Absent when the log
	// is not recorded.
	trace?(session: string | undefined): SessionTrace;
	trace_span?(
		session: string | undefined,
		id: number,
	): TraceSpanDetail | undefined;
};
