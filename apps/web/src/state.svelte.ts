// The conversation as the page sees it. The caches live as long as the
// reader does, so a streaming reply does not recompute a diff or rehash an
// image on every update.
import {
	context_meter,
	reviews_of,
	type Conversation,
	type ReviewItem,
} from '@svarness/core';
import {
	agent_rows,
	branch_diff_files,
	reply_ms,
	type AgentsPort,
	type ApprovalKey,
	type ApprovalValues,
} from '@svarness/view';
import { view_hash } from './views';
import { create_wire_caches } from './wire-caches';
import type {
	WebTheme,
	WireAgent,
	WireBranch,
	WireMessage,
	WireScalars,
} from './wire';
import { wire_queued, wire_widget } from './wire-map';

// Only the fields the page follows.
export type WireSettings = {
	approval_values?(): ApprovalValues;
	set_approval?(key: ApprovalKey, value: string): Promise<void>;
	readonly theme: string;
	readonly check: string;
	readonly tab_title: string;
	readonly title_spinner: string;
	readonly spinner_speed: string;
	// The workspace folder's name, for the tab title.
	readonly project: string;
};

// What the page's tab title needs; null while the setting is off.
const wire_tab_title = (
	settings: WireSettings,
): WireScalars['tab_title'] =>
	settings.tab_title === 'on'
		? {
				spinner: settings.title_spinner,
				speed_ms: Number(settings.spinner_speed),
				project: settings.project,
			}
		: null;

export type WireState = ReturnType<
	ReturnType<typeof create_state_reader>['read_state']
>;

// What the reader needs of the team: the panel's rows, and the agent whose
// conversation the page shows now, if any.
export type AgentsView = {
	rows(): WireAgent[];
	viewed():
		| {
				name: string;
				conversation: Conversation;
				// Its kept branch, while the user has not decided it.
				review?: ReviewItem;
		  }
		| undefined;
};

/** The team as the page reads it, and the agent it has open now. */
export function create_agents_view(
	team: () => AgentsPort | undefined,
	viewing: () => string | undefined,
): AgentsView {
	return {
		rows: () => agent_rows(team()?.listed ?? []),
		viewed() {
			const name = viewing();
			const agent = name ? team()?.agent(name) : undefined;

			return (
				agent && {
					name: agent.name,
					conversation: agent.conversation,
					review: team()?.branch_review(agent.name),
				}
			);
		},
	};
}

// The branch review the page shows: the open agent's, else the oldest review.
function wire_branch(
	review: ReviewItem | undefined,
): WireBranch | null {
	const { branch, agent } = review ?? {};

	if (!branch || !agent) return null;

	return {
		agent,
		branch: branch.branch,
		commits: branch.commits,
		diffstat: branch.diffstat,
		files: branch_diff_files(branch.diff),
		loading: branch.loading,
		busy: branch.busy,
		error: branch.error ?? null,
	};
}

export function create_state_reader(
	coordinator: Conversation,
	settings: WireSettings,
	themes: readonly WebTheme[],
	names?: { session_name?(): string; peer_notice?(): string },
	team?: AgentsView,
) {
	const { image_hash, wire_change } = create_wire_caches();

	function read_state() {
		const viewed = team?.viewed();
		const chat = viewed?.conversation ?? coordinator;
		const [first, ...behind] = reviews_of(coordinator);

		const messages: WireMessage[] = $state
			.snapshot(chat.messages)
			.map((m) => ({
				role: m.role,
				text: m.text,
				images: m.images?.map((image) => ({
					name: image.name,
					bytes: image.bytes,
					hash: image_hash(image),
				})),
				changes: m.changes?.map(wire_change),
				commands: m.commands,
				check: m.check,
				thinking: m.thinking,
				took_ms: m.telemetry && reply_ms(m.telemetry),
				compaction: m.compaction,
				widgets: m.widgets,
				views: m.views?.map((v) => ({
					name: v.name,
					hash: view_hash(v.template),
					data: v.data,
					error: v.error,
				})),
			}));

		const scalars: WireScalars = {
			phase: chat.phase,
			activity: chat.activity ?? null,
			run_started_at: chat.run_started_at ?? null,
			error: chat.error ?? null,
			mode: coordinator.mode,
			// Reviews, the queue and pins belong to the coordinator; its
			// actions would act on the wrong conversation from an agent's view.
			pending:
				!viewed && first?.change
					? {
							...wire_change(first.change),
							after: first.change.after,
						}
					: null,
			pending_command: (!viewed && first?.run) || null,
			pending_branch: wire_branch(viewed ? viewed.review : first),
			review_agent: (!viewed && first?.agent) || null,
			review_more: viewed ? 0 : behind.length,
			widgets: viewed ? [] : chat.widgets.map(wire_widget),
			theme:
				themes.find((t) => t.name === settings.theme) ?? themes[0],
			check: settings.check,
			approvals: settings.approval_values?.(),
			queue: viewed ? [] : chat.queue.items.map(wire_queued),
			round_limit: chat.round_limit ?? null,
			suggestion: viewed ? '' : chat.suggestion,
			session_name: names?.session_name?.() ?? '',
			peer_notice: viewed ? undefined : names?.peer_notice?.(),
			tab_title: wire_tab_title(settings),
			meter: context_meter(chat.messages) ?? null,
			agents: team?.rows() ?? [],
			viewing: viewed?.name ?? null,
		};

		return { messages, scalars };
	}

	return { read_state, image_hash };
}
