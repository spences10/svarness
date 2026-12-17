import type { ExtensionContext } from '@svarness/domain/extension-api';
import { coordinator } from '@svarness/team';
import { send_room } from './delivery.ts';
import { directory, edit_members } from './participants.ts';
import {
	message_option,
	post_detail,
	room_actions,
	room_menu,
	room_option,
	room_roster,
} from './room-view.ts';
import type { RoomHost, RoomRecord } from './types.ts';

function room_request(input: string) {
	const [action] = input.split(/\s+/, 1);

	if (!input || input === 'list') return { action: 'list', rest: '' };

	if (
		action.startsWith('@') ||
		room_actions.some((item) => item.id === action)
	)
		return { action, rest: input.slice(action.length).trim() };

	return { action: 'create', rest: input };
}

async function room_history(
	host: RoomHost,
	room: RoomRecord,
	action: 'history' | 'reply',
	rest: string,
	{ ui, signal }: ExtensionContext,
) {
	const posts = host.store.history(room.id);

	if (!posts.length) return `No messages in ${room.name}.`;

	const selected = await ui.panel({
		kind: 'pick',
		title: `${action === 'history' ? 'Messages' : 'Reply'} · ${room.name}`,
		options: posts.reverse().map(message_option),
	});

	if (!selected || signal.aborted) return;
	const post = host.store.lookup(host.self().id, selected);

	if (!post) return 'This room message is no longer available.';

	if (action === 'history') {
		const parent = post.reply_to
			? host.store.lookup(host.self().id, post.reply_to)
			: undefined;

		return post_detail(
			room,
			post,
			parent,
			host.store.outcomes(post.id),
		);
	}

	const author = room.members.find(
		(member) => member.id === post.sender,
	);

	if (!author) return `@${post.author} is no longer in this room.`;

	const body =
		rest ||
		(await ui.panel({
			kind: 'input',
			title: `Reply to @${author.alias}`,
			text: post.text,
		}));

	if (body && !signal.aborted)
		return send_room(host, room, author.alias, body, signal, post.id);
}

async function select_room(
	host: RoomHost,
	rooms: RoomRecord[],
	name: string,
	ctx: ExtensionContext,
) {
	const self = host.self();
	const matches = rooms.filter((room) => room.name === name);
	let room: RoomRecord | undefined = matches[0];

	if (matches.length > 1) {
		const selected = await ctx.ui.panel({
			kind: 'pick',
			title: `Choose ${name}`,
			options: matches.map((item) => room_option(item)),
		});

		room = matches.find((item) => item.id === selected);

		if (!room || ctx.signal.aborted) return;
	}

	if (room) host.store.select(self.id, room.id);
	else {
		host.retain(self);
		room = host.store.create(name, {
			...self,
			kind: 'session',
			alias: coordinator,
		});
	}

	return room;
}

export async function manage_rooms(
	host: RoomHost,
	args: string,
	ctx: ExtensionContext,
) {
	const { ui, signal } = ctx;
	const { store } = host;
	const self = host.self();
	const { rooms, current } = store.selection(self.id);
	let { action, rest } = room_request(args.trim());

	const show = async (room: RoomRecord) =>
		room_roster(room, self.id, await directory(host, signal));

	if (action === 'list') {
		const picked = await ui.panel(room_menu(rooms, current));

		if (!picked || signal.aborted) return;
		const selected = rooms.find((item) => item.id === picked);

		if (selected) {
			store.select(self.id, selected.id);

			return show(selected);
		}

		action = picked;
	}

	if (
		(action === 'create' || (action === 'rename' && current)) &&
		!rest
	) {
		const name = await ui.panel({
			kind: 'input',
			title: action === 'create' ? 'Create room' : 'Rename room',
			placeholder: 'Room name',
			value: action === 'rename' ? current?.name : undefined,
		});

		if (!name?.trim() || signal.aborted) return;
		rest = name.trim();
	}

	if (action === 'create') {
		const selected = await select_room(host, rooms, rest, ctx);

		return selected && show(selected);
	}

	if (!current) return 'Open a room with /room first.';

	if (action.startsWith('@'))
		return send_room(host, current, action.slice(1), rest, signal);

	if (action === 'invite' || action === 'remove')
		return edit_members(host, current, action, rest, ctx);

	if (action === 'history' || action === 'reply')
		return room_history(host, current, action, rest, ctx);

	if (action === 'leave' || action === 'delete') {
		if (rest && rest !== current.name)
			return `Active room: ${current.name}. Use /room to switch rooms.`;

		if (action === 'leave') {
			store.select(self.id, undefined);

			return `Left ${current.name}. Reopen it with /room.`;
		}

		store.delete(current.id);

		return `Deleted room ${current.name}.`;
	}

	if (action === 'rename') {
		if (
			rooms.some(
				(room) =>
					room.id !== current.id &&
					room.coordinator === current.coordinator &&
					room.name === rest,
			)
		)
			return `Room ${rest} already exists.`;
		store.rename(current.id, rest);

		return show({ ...current, name: rest });
	}

	return show(current);
}
