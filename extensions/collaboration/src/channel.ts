import type { ExtensionContext } from 'svarness';
import { directory } from './participants.ts';
import { room_feed, type RoomWatch } from './room-feed.ts';
import type {
	RoomHost,
	RoomParticipant,
	RoomRecord,
} from './types.ts';

export function room_channel(
	host: RoomHost,
	room: RoomRecord,
	watch: RoomWatch,
	signal: AbortSignal,
) {
	const self = host.self().id;
	const lifetime = host.lifetime();
	let live: ReadonlyMap<string, RoomParticipant> | undefined;

	// Peer connections can change without a write to the channel store.
	const observe: RoomWatch = (publish) => {
		const controller = new AbortController();
		const active = AbortSignal.any([
			signal,
			lifetime,
			controller.signal,
		]);
		let timer: ReturnType<typeof setTimeout> | undefined;
		let snapshot: string | undefined;

		const stop = watch((current) => {
			if (current?.id !== room.id || host.self().id !== self)
				controller.abort();
			if (!active.aborted) publish(current);
		});

		function close() {
			clearTimeout(timer);
			stop();
			publish(undefined);
		}

		async function refresh_presence() {
			const next = await directory(host, active).catch(
				() => undefined,
			);
			if (active.aborted) return;
			const current = host.store.selection(self).current;
			if (current?.id !== room.id || host.self().id !== self) {
				controller.abort();
				return;
			}
			const state =
				next &&
				JSON.stringify(
					current.members.map(({ id }) => [
						id,
						next.has(id),
						next.get(id)?.status,
					]),
				);
			live = next;
			if (state !== snapshot) {
				snapshot = state;
				publish(current);
			}
			if (!active.aborted) timer = setTimeout(poll, 1000);
		}

		function poll() {
			void refresh_presence().catch((error) => {
				if (!active.aborted) host.notify(String(error));
			});
		}

		if (active.aborted) close();
		else {
			active.addEventListener('abort', close, { once: true });
			poll();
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
				title: `Post to ${room.name} · no notification`,
				placeholder:
					'Shared with room members. Mentions here are plain text.',
			})
		)?.trim();
	if (!body || signal.aborted || lifetime.aborted) return;
	if (host.self().id !== self || host.store.active(self) !== room.id)
		return 'Room changed. Open the room and post again.';

	// A room-wide post with no recipients is visible but never enqueued.
	host.store.post(room.id, self, host.everyone, body, []);
	return `Posted to ${room.name} · nobody notified`;
}
