import type { ExtensionView, ViewContext } from 'svarness';
import {
	post_quiet,
	watch_directory,
	type Directory,
} from './channel.ts';
import { error_text, send_room } from './delivery.ts';
import { create_room, invitation_choices } from './participants.ts';
import { channel_snapshot, type RoomWatch } from './room-feed.ts';
import type {
	DirectMessage,
	RoomHost,
	RoomMember,
	RoomParticipant,
	RoomRecord,
} from './types.ts';
import { workspace_layout } from './workspace-layout.ts';

type Page =
	| { kind: 'channel'; member?: string }
	| { kind: 'direct'; peer: RoomParticipant }
	| { kind: 'invite' | 'create' | 'overview' };

export type Channel = ReturnType<typeof channel_snapshot>;

export class Workspace {
	readonly self: string;
	readonly host: RoomHost;
	readonly drafts = new Map<string, string>();
	readonly sending = new Set<string>();
	rooms: RoomRecord[] = [];
	room?: RoomRecord;
	channel?: Channel;
	live?: Directory;
	messages: DirectMessage[] = [];
	page: Page = { kind: 'channel' };
	thread?: string;
	navigation = false;
	notice = '';
	view!: ViewContext;

	constructor(host: RoomHost) {
		this.host = host;
		this.self = host.self().id;
	}

	get member() {
		const page = this.page;

		if (page.kind === 'channel' && page.member)
			return this.room?.members.find((m) => m.id === page.member);
	}

	get entry() {
		if (this.thread)
			return this.channel?.entries.find(
				(e) => e.post.id === this.thread,
			);
	}

	get draft_id() {
		if (this.page.kind === 'direct')
			return 'direct:' + this.page.peer.id;

		if (this.page.kind === 'create') return 'create';

		if (this.thread) return 'reply:' + this.thread;

		return `room:${this.room?.id}:${this.member?.id ?? ''}`;
	}

	get input_id() {
		return 'compose:' + this.draft_id;
	}

	get timeline_id() {
		return 'timeline:' + this.page.kind + ':' + this.draft_id;
	}

	get suggestions() {
		if (
			this.page.kind !== 'channel' ||
			this.member ||
			this.thread ||
			!this.room
		)
			return [];
		const draft = this.drafts.get(this.draft_id) ?? '';

		if (!/^@\S*$/.test(draft)) return [];

		return [
			...this.room.members.map((m) => m.alias),
			this.host.everyone,
		].filter((alias) => alias.startsWith(draft.slice(1)));
	}

	browse() {
		this.navigation = true;
		const target = this.room ?? this.rooms[0];
		this.view.focus(target ? 'room:' + target.id : 'new');
	}

	focus_page() {
		if (this.page.kind === 'channel' && !this.room) {
			const first = this.rooms[0];
			this.view.focus(first ? 'room:' + first.id : 'new');
		} else if (
			this.page.kind === 'invite' ||
			this.page.kind === 'overview'
		) {
			this.view.focus(this.timeline_id);
		} else this.view.focus(this.input_id);
	}

	get candidates() {
		return this.room && this.live
			? invitation_choices(this.room, this.live, this.host.everyone)
			: [];
	}

	read() {
		if (this.view.signal.aborted) return;

		if (this.host.self().id !== this.self) return this.view.close();
		const { rooms, current } = this.host.store.selection(this.self);
		const changed = current?.id !== this.room?.id;
		this.rooms = rooms;
		this.room = current;
		this.channel =
			current && channel_snapshot(this.host.store, current);

		if (this.page.kind === 'direct') {
			this.messages = this.host.store.direct_history(
				this.self,
				this.page.peer.id,
			);
		} else if (
			this.page.kind !== 'create' &&
			(changed ||
				(this.page.kind === 'channel' &&
					this.page.member &&
					!this.member))
		) {
			this.go({ kind: 'channel' });
		}

		if (this.thread && !this.entry) this.thread = undefined;
	}

	go(page: Page, thread?: string) {
		this.navigation = false;
		this.page = page;
		this.thread = thread;
		this.notice = '';

		if (page.kind === 'direct')
			this.messages = this.host.store.direct_history(
				this.self,
				page.peer.id,
			);
		this.focus_page();
	}

	back() {
		if (this.navigation) {
			this.navigation = false;
			this.focus_page();
		} else if (this.thread) this.go(this.page);
		else if (this.page.kind !== 'channel' || this.member)
			this.go({ kind: 'channel' });
		else return false;

		return true;
	}

	select(id: string) {
		try {
			this.host.store.select(this.self, id);
			this.go({ kind: 'channel' });
			this.read();
		} catch (error) {
			this.notice = error_text(error);
		}
	}

	invite(room: RoomRecord, member: RoomMember) {
		try {
			this.check_room(room);
			this.host.store.invite(room.id, member);
			this.go({ kind: 'channel' });
			this.read();
			this.notice = `Invited @${member.alias}`;
		} catch (error) {
			this.notice = error_text(error);
		}
	}

	check_room(room: RoomRecord) {
		if (this.host.store.active(this.self) !== room.id)
			throw new Error('Room changed. Check the destination.');
	}

	// Only a leading address in the main channel changes the destination.
	address(value: string) {
		const post = this.entry?.post;

		if (post) {
			const author = this.room?.members.find(
				(m) => m.id === post.sender,
			);

			return {
				alias: author?.alias,
				body: value.trim(),
				missing: !author,
			};
		}

		if (this.member && this.member.id !== this.self)
			return { alias: this.member.alias, body: value.trim() };
		const match = /^@(\S*)\s*/.exec(value.trimStart());

		if (!match) return { body: value.trim() };
		const alias = match[1];

		return {
			alias,
			body: value.trimStart().slice(match[0].length).trim(),
			missing:
				alias !== this.host.everyone &&
				!this.room?.members.some((m) => m.alias === alias),
		};
	}

	async submit(id: string, value: string) {
		const { host, page, room, view } = this;
		const text = value.trim();

		if (
			!text ||
			this.sending.has(id) ||
			id !== this.draft_id ||
			view.signal.aborted
		)
			return;

		if (host.self().id !== this.self) return view.close();
		this.sending.add(id);
		this.notice = '';

		try {
			let notice = '';

			if (page.kind === 'create') {
				create_room(host, text);
				this.go({ kind: 'channel' });
			} else if (page.kind === 'direct') {
				await host.deliver(page.peer, text, view.signal);

				if (view.signal.aborted) return;

				try {
					host.store.save_direct(this.self, page.peer.id, text);
					notice = 'Sent privately';
				} catch (error) {
					notice =
						'Sent privately, history not saved: ' + error_text(error);
				}
			} else if (room && page.kind === 'channel') {
				this.check_room(room);
				const { alias, body, missing } = this.address(text);

				if (missing || !body)
					throw new Error(
						'Choose a current member and enter a message.',
					);
				notice = alias
					? await send_room(
							host,
							room,
							{ alias },
							body,
							view.signal,
							this.thread,
						)
					: post_quiet(host, room, body);
			} else return;

			if (this.drafts.get(id) === value) this.drafts.delete(id);
			this.read();

			if (id === this.draft_id) this.notice = notice;
		} catch (error) {
			if (id === this.draft_id) this.notice = error_text(error);
		} finally {
			this.sending.delete(id);
		}
	}
}

export function room_workspace(
	host: RoomHost,
	watch: RoomWatch,
): ExtensionView {
	const state = new Workspace(host);

	return {
		title: 'Collaboration',
		mount(view) {
			state.view = view;

			const stop = watch(() => {
				state.read();
				view.refresh();
			});

			state.focus_page();
			watch_directory(host, view.signal, (live) => {
				state.live = live;
				view.refresh();
			});

			return stop;
		},
		on_key(key, view) {
			if (key.kind !== 'press') return;

			if (key.name === 'escape') return state.back();

			if (
				key.name === 'tab' &&
				!key.shift &&
				view.focused === state.input_id
			) {
				const [alias] = state.suggestions;

				if (!alias) return;
				state.drafts.set(state.draft_id, '@' + alias + ' ');

				return true;
			}

			if (key.ctrl && key.name === 'g') {
				if (state.navigation) state.back();
				else state.browse();

				return true;
			}
		},
		render: () => workspace_layout(state),
	};
}
