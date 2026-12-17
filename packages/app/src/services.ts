import type { TitleSource } from '@svarness/history';
import type { ModelAccess } from '@svarness/model';
import type { ObservabilityStore } from '@svarness/observability';
import type {
	AgentArchive,
	EndedAgent,
} from '@svarness/presentation';
import type { ModelUsage } from '@svarness/telemetry';
import type { StorageServices } from './storage.ts';
import type { ProjectTrust } from './trust.ts';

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

import type {
	AgentInfo,
	ContextBreakdown,
	ImageAttachment,
	ObservabilityReports,
	SessionTrace,
	TraceSpanDetail,
	UsageScope,
	UsageSummary,
} from '@svarness/domain';

export type AppServices = {
	workspace: string;
	list_sessions(query?: string): readonly {
		id: string;
		title: string;
		updated: number;
		parent_id: string | null;
		parent_turn: number | null;
	}[];
	current_session(): string;
	session_signal?(): AbortSignal;
	session_name?(): string;
	save_error?(): string | undefined;
	flush_session?(): void;
	peer_notice?(): string;
	record_delivery?: ObservabilityStore['record_delivery'];
	session_title(): { title: string; source: TitleSource } | undefined;
	rename_session(title: string): string;
	branch_session(
		turn_index: number | null,
		name?: string,
	): {
		draft: string;
		images: ImageAttachment[];
	};
	resume_session(id: string): void;
	agent_parent?(): string | undefined;
	saved_agent_name?(): string | undefined;
	ended_agents?(): readonly EndedAgent[];
	agent_archive?: AgentArchive;
	new_session(): void;
	list_files(
		directory: string,
		signal?: AbortSignal,
	): Promise<{ entries: string[]; omitted: boolean }>;
	agent_info?(): AgentInfo;
	trust?: ProjectTrust;
	context_breakdown?(): ContextBreakdown | undefined;
	read_file(path: string, signal?: AbortSignal): Promise<string>;
	dashboard?(): Promise<string>;
	dashboard_url?(): string | undefined;
	open_url(url: string): Promise<boolean>;
	copy_text(text: string): Promise<boolean>;
	read_clipboard(): Promise<string | undefined>;
	usage(scope: UsageScope): UsageSummary;
	usage_models?(): ModelUsage[];
	storage?: StorageServices;
	eval_advice?(case_name?: string): Promise<string>;
	model_history?(): string;
	observability?: Pick<ObservabilityReports, 'overview' | 'tools'>;
	trace?(): SessionTrace;
	trace_span?(id: number): TraceSpanDetail | undefined;
};

export type AdviceServices = Pick<
	AppServices,
	'eval_advice' | 'model_history'
>;
