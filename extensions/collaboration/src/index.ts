import type { ExtensionApi } from '@svarness/domain/extension-api';
import type { MentionProvider } from '@svarness/presentation';
import { SvelteMap } from 'svelte/reactivity';
import { receive_pending } from './delivery.ts';
import { participant_targets } from './participants.ts';
import { manage_rooms } from './room-manager.ts';
import type { RoomHost, RoomRecord } from './types.ts';

export { open_room_store, type RoomStore } from './store.ts';

export type { RoomHost, RoomParticipant } from './types.ts';

export const room_command_info = {
	name: 'room',
	description:
		'Manage rooms, follow live threads, share a plan or send to @name or @all',
};

export function create_collaboration(command: string) {
	let host: RoomHost | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	const selected = new SvelteMap<string, string>();
	const listeners = new Set<(current?: RoomRecord) => void>();

	function watch(listener: (current?: RoomRecord) => void) {
		if (host) listener(host.store.selection(host.self().id).current);
		listeners.add(listener);

		return () => listeners.delete(listener);
	}

	function active() {
		return host && selected.get(host.self().id);
	}

	function refresh(connection: RoomHost) {
		const { store } = connection;
		const self = connection.self();
		const { rooms, current } = store.selection(self.id);
		const name = current?.name;

		if (name) selected.set(self.id, name);
		else selected.delete(self.id);

		if (rooms.length) connection.retain(self);

		for (const listener of listeners) listener(current);
	}

	function bind(connection: RoomHost) {
		clearInterval(timer);
		host = connection;
		let revision: number | undefined;
		let previous: string | undefined;

		function poll() {
			try {
				const id = connection.self().id;
				const next = connection.store.revision();

				if (id === previous && next === revision) return;
				previous = id;
				revision = next;
				refresh(connection);
				void receive_pending(connection).catch((error) =>
					connection.notify(String(error)),
				);
			} catch (error) {
				connection.notify(String(error));
			}
		}

		poll();
		timer = setInterval(poll, 1000);
		timer.unref();
	}

	const mentions: MentionProvider = {
		command,
		title: 'Files · Sessions · Agents',
		scoped_title: 'Room members',
		targets: async (only, signal) =>
			host ? participant_targets(host, command, only, signal) : [],
	};

	function register(api: ExtensionApi) {
		api.on_dispose(() => {
			clearInterval(timer);
			listeners.clear();
			host = undefined;
		});
		api.register_command({
			...room_command_info,
			async run(args, ctx) {
				if (!ctx.session) return 'Rooms need a live session.';

				if (!host)
					return 'Enable Agents in F2 → Extensions, then run /reload.';
				const connection = host;

				const result = await manage_rooms(
					connection,
					args,
					ctx,
					watch,
				);

				if (!ctx.signal.aborted) refresh(connection);

				return result;
			},
		});
	}

	return { register, mentions, active, bind };
}
