import type { ExtensionContext } from 'svarness';
import { directory } from './participants.ts';
import { room_feed, type RoomWatch } from './room/feed.ts';
import type {
	RoomHost,
	RoomParticipant,
	RoomRecord,
} from './types.ts';

export type Directory = ReadonlyMap<string, RoomParticipant>;

// Reachability can change without a write to the room database.
export function watch_directory(
	host: RoomHost,
	signal: AbortSignal,
	publish: (live?: Directory) => void,
) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let snapshot: string | undefined;

	async function refresh() {
		const live = await directory(host, signal).catch(() => undefined);

		if (signal.aborted) return;
		const next = live && JSON.stringify([...live.values()]);

		if (next !== snapshot) {
			snapshot = next;
			publish(live);
		}

		if (!signal.aborted) timer = setTimeout(poll, 1000);
	}

	function poll() {
		void refresh().catch((error) => {
			if (!signal.aborted) host.notify(String(error));
		});
	}

	signal.addEventListener('abort', () => clearTimeout(timer), {
		once: true,
	});
	poll();
}

export function room_channel(
	host: RoomHost,
	room: RoomRecord,
	watch: RoomWatch,
	signal: AbortSignal,
) {
	const self = host.self().id;
	const lifetime = host.lifetime();
	let live: Directory | undefined;

	const observe: RoomWatch = (publish) => {
		const controller = new AbortController();

		const active = AbortSignal.any([
			signal,
			lifetime,
			controller.signal,
		]);

		function update(current?: RoomRecord) {
			if (current?.id !== room.id || host.self().id !== self)
				controller.abort();

			if (!active.aborted) publish(current);
		}

		const stop = watch(update);

		function close() {
			stop();
			publish(undefined);
		}

		if (active.aborted) close();
		else {
			active.addEventListener('abort', close, { once: true });
			watch_directory(host, active, (next) => {
				live = next;
				update(host.store.selection(self).current);
			});
		}

		return () => controller.abort();
	};

	return room_feed(host.store, room, observe, {
		self,
		live: () => live,
	});
}

export async function post_update(
	host: RoomHost,
	room: RoomRecord,
	text: string,
	{ ui, signal }: ExtensionContext,
) {
	const self = host.self().id;
	const lifetime = host.lifetime();

	const body =
		text ||
		(
			await ui.panel({
				kind: 'input',
				title: `Post to ${room.name} (no notification)`,
				placeholder:
					'Shared with room members. Mentions here are plain text.',
			})
		)?.trim();

	if (!body || signal.aborted || lifetime.aborted) return;

	if (host.self().id !== self || host.store.active(self) !== room.id)
		return 'Room changed. Open the room and post again.';

	return post_quiet(host, room, body);
}

export function post_quiet(
	host: RoomHost,
	room: RoomRecord,
	body: string,
) {
	// A room-wide post with no recipients is visible but never enqueued.
	host.store.post(room.id, host.self().id, host.everyone, body, [], {
		role: 'user',
	});

	return `Posted to ${room.name}. Nobody was notified.`;
}
