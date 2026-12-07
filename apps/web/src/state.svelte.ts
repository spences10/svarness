// The conversation as the page sees it. The caches live as long as the
// reader does, so a streaming reply does not recompute a diff or rehash an
// image on every update.
import {
	context_meter,
	reviews_of,
	type Conversation,
	type FileChange,
	type ImageAttachment,
} from '@svarness/core';
import { reply_ms } from '@svarness/view';
import { diff_lines } from '@svarness/view/diff';
import { createHash } from 'node:crypto';
import { remember } from './remember';
import { view_hash } from './views';
import type {
	WebTheme,
	WireChange,
	WireMessage,
	WireScalars,
} from './wire';
import { wire_queued, wire_widget } from './wire-map';

// Only the fields the page follows.
export type WireSettings = {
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

export function create_state_reader(
	chat: Conversation,
	settings: WireSettings,
	themes: readonly WebTheme[],
	names?: { session_name?(): string },
) {
	const diffs = new Map<string, string[]>();
	const hashes = new Map<string, string>();

	const diff_of = (change: FileChange) =>
		remember(
			diffs,
			String(
				Bun.hash(
					`${change.before === null ? 'new' : 'old'}\0${change.before ?? ''}\0${change.after}`,
				),
			),
			() => diff_lines(change.before ?? '', change.after),
		);

	// SHA-256 of an image's data, remembered per data string so a streaming
	// reply does not rehash every image on each update.
	const image_hash = (image: ImageAttachment) => {
		const data = image.data;

		if (image.omitted || !data) return undefined;

		return remember(hashes, data, () =>
			createHash('sha256').update(data).digest('hex'),
		);
	};

	const wire_change = (change: FileChange): WireChange => ({
		path: change.path,
		status: change.status,
		error: change.error,
		outside: change.outside,
		reason: change.reason,
		omitted: change.omitted,
		created: change.before === null,
		diff: change.omitted ? [] : diff_of(change),
	});

	function read_state() {
		const [first, ...behind] = reviews_of(chat);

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
			mode: chat.mode,
			pending: first?.change
				? { ...wire_change(first.change), after: first.change.after }
				: null,
			pending_command: first?.run ?? null,
			review_agent: first?.agent ?? null,
			review_more: behind.length,
			widgets: chat.widgets.map(wire_widget),
			theme:
				themes.find((t) => t.name === settings.theme) ?? themes[0],
			check: settings.check,
			queue: chat.queue.items.map(wire_queued),
			round_limit: chat.round_limit ?? null,
			suggestion: chat.suggestion,
			session_name: names?.session_name?.() ?? '',
			tab_title: wire_tab_title(settings),
			meter: context_meter(chat.messages) ?? null,
		};

		return { messages, scalars };
	}

	return { read_state, image_hash };
}
