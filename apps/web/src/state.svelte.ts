// The conversation as the page sees it. The caches live as long as the
// reader does, so a streaming reply does not recompute a diff or rehash an
// image on every update.
import { context_meter, type Conversation } from '@svarness/core';
import {
	agent_rows,
	splash_facts,
	type AgentsPort,
	type ApprovalKey,
	type ApprovalValues,
} from '@svarness/view';
import { untrack } from 'svelte';
import { create_wire_caches } from './wire/caches.ts';
import type {
	WebTheme,
	WireAgent,
	WireCommand,
	WireScalars,
} from './wire/index.ts';
import { wire_queued, wire_widget } from './wire/map.ts';
import { wire_messages } from './wire/messages.ts';

// Only the fields the page follows.
export type WireSettings = {
	approval_values?(): ApprovalValues;
	policy_changed?(): void;
	set_approval?(key: ApprovalKey, value: string): Promise<void>;
	readonly activity_display: string;
	set(key: 'activity_display', value: string): void;
	readonly active_theme: WebTheme;
	readonly check: string;
	readonly enter_reply: string;
	readonly splash: string;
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

// What the splash shows; null while the Splash setting is off.
const wire_splash = (
	settings: WireSettings,
	version: string,
): WireScalars['splash'] =>
	settings.splash === 'off'
		? null
		: {
				animate: settings.splash === 'on',
				facts: splash_facts({
					version,
					node: process.versions.node,
					workspace: settings.project,
				}),
			};

export type WireState = ReturnType<
	ReturnType<typeof create_state_reader>['read_state']
>;

// What the reader needs of the team: the panel's rows, and the agent whose
// conversation the page shows now, if any.
export type AgentsView = {
	rows(): WireAgent[];
	viewed(): { key: string; conversation: Conversation } | undefined;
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
				agent?.conversation && {
					key: agent.saved_id ?? agent.name,
					conversation: agent.conversation,
				}
			);
		},
	};
}

export function create_state_reader(
	coordinator: Conversation,
	settings: WireSettings,
	names?: {
		session_name?(): string;
		agent_parent?(): string | undefined;
		saved_agent_name?(): string | undefined;
		peer_notice?(): string;
		version?(): string;
		model_name?(): string;
	},
	team?: AgentsView,
	commands?: (viewing: boolean) => WireCommand[],
) {
	const caches = create_wire_caches();

	const active = () =>
		team?.viewed() ?? { key: null, conversation: coordinator };

	function read_state() {
		const { key: viewing, conversation: chat } = active();
		const viewed = viewing !== null;

		// Assign keys before snapshotting loses the conversation's object identities.
		const messages = $state.snapshot(
			wire_messages(chat.messages, caches),
		);

		const scalars: WireScalars = {
			phase: chat.phase,
			activity: chat.activity ?? null,
			activity_display: settings.activity_display,
			run_started_at: chat.run_started_at ?? null,
			error: chat.error ?? null,
			widgets: viewed ? [] : chat.widgets.map(wire_widget),
			theme: settings.active_theme,
			model: names?.model_name?.() ?? '',
			check: settings.check,
			approvals: settings.approval_values?.(),
			queue: viewed ? [] : chat.queue.items.map(wire_queued),
			suggestion: viewed ? '' : chat.suggestion,
			enter_queues: settings.enter_reply === 'queue',
			session_name: names?.session_name?.() ?? '',
			agent_parent: names?.agent_parent?.(),
			saved_agent_name: names?.saved_agent_name?.(),
			peer_notice: viewed ? undefined : names?.peer_notice?.(),
			tab_title: wire_tab_title(settings),
			splash: wire_splash(settings, names?.version?.() ?? ''),
			meter: context_meter(chat.messages) ?? null,
			agents: team?.rows() ?? [],
			viewing,
			commands: commands?.(viewed) ?? [],
		};

		return { messages, scalars };
	}

	return {
		read_state,
		// Asset requests read the current transcript without subscribing to it.
		messages: () => untrack(() => active().conversation.messages),
		image_hash: caches.image_hash,
	};
}
