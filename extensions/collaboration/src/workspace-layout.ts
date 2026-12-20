import type { ViewAction, ViewNode } from 'svarness';
import { room_activity } from './activity.ts';
import { compact_id, member_label } from './room-view.ts';
import type { RoomParticipant } from './types.ts';
import type { Channel, Workspace } from './workspace.ts';

type Tone = Extract<ViewNode, { type: 'text' }>['tone'];
const text = (
	content: string,
	tone: Tone = 'text',
	bold = false,
): ViewNode => ({ type: 'text', content, tone, bold });
const button = (
	id: string,
	label: string,
	on_press: ViewAction,
	selected = false,
): ViewNode => ({ type: 'button', id, label, on_press, selected });
const heading = (label: string) => text(label, 'accent', true);
const clock = (time: number) =>
	new Date(time).toTimeString().slice(0, 5);

function fit(label: string, width: number) {
	const chars = Array.from(label);
	return chars.length <= width
		? label
		: chars.slice(0, Math.max(1, width - 1)).join('') + '…';
}

function peer_name(state: Workspace, peer: RoomParticipant) {
	const member = state.room?.members.find((m) => m.id === peer.id);
	return peer.name === 'Untitled' && member
		? '@' + member.alias
		: peer.name;
}

function navigation(state: Workspace, width: number): ViewNode {
	const { rooms, room, page, self, live, collapsed } = state;
	const items: ViewNode[] = [heading('  Collaboration')];
	function section(id: string, name: string) {
		const closed = collapsed.has(id);
		items.push(
			text(''),
			button('section:' + id, (closed ? '▸ ' : '▾ ') + name, () => {
				if (closed) collapsed.delete(id);
				else collapsed.add(id);
			}),
		);
		return !closed;
	}
	function choice(
		id: string,
		name: string,
		selected: boolean,
		press: ViewAction,
		suffix = '',
	) {
		const unseen = state.unread.get(id)?.count;
		if (unseen) suffix += `  (${unseen})`;
		items.push(
			button(
				id,
				fit(name, width - suffix.length - 4) + suffix,
				press,
				selected,
			),
		);
	}
	if (section('rooms', 'Rooms')) {
		const names = Map.groupBy(rooms, (r) => r.name);
		for (const item of rooms) {
			const duplicate = names.get(item.name)!.length > 1;
			choice(
				'room:' + item.id,
				'# ' + item.name,
				item.id === room?.id &&
					page.kind !== 'direct' &&
					!state.member,
				() => state.select(item.id),
				duplicate ? ' · ' + compact_id(item.id) : '',
			);
		}
		items.push(
			button('new', '+ New room', () => state.go({ kind: 'create' })),
		);
	}
	if (room && section('members', 'Members')) {
		for (const { id, alias, presence, agent_status } of room_activity(
			room,
			self,
			live,
		)) {
			const dot =
				presence === 'online'
					? '●'
					: presence === 'unknown'
						? '·'
						: '○';
			const suffix =
				id === self
					? ' (you)'
					: agent_status
						? ' · ' + agent_status
						: '';
			choice(
				'member:' + id,
				`${dot} @${alias}`,
				state.member?.id === id,
				() => state.go({ kind: 'channel', member: id }),
				suffix,
			);
		}
		items.push(
			button('invite', '+ Invite', () =>
				state.go({ kind: 'invite' }),
			),
		);
	}
	if (section('direct', 'Direct messages')) {
		const peers = [...(live?.values() ?? [])].filter(
			(peer) => peer.id !== self,
		);
		const names = Map.groupBy(peers, (peer) =>
			peer_name(state, peer),
		);
		for (const peer of peers) {
			const name = peer_name(state, peer);
			const duplicate = names.get(name)!.length > 1;
			choice(
				'direct:' + peer.id,
				'● ' + name,
				page.kind === 'direct' && page.peer.id === peer.id,
				() => state.go({ kind: 'direct', peer }),
				duplicate ? ' · ' + compact_id(peer.id) : '',
			);
		}
		if (!peers.length)
			items.push(
				text(live ? '  No live peers' : '  Finding peers…', 'muted'),
			);
	}
	return {
		type: 'scroll',
		id: 'rooms',
		width,
		height: '100%',
		children: items,
	};
}

function post_row(
	state: Workspace,
	entry: Channel['entries'][number],
): ViewNode[] {
	const { post, results, activity, open, thread } = entry;
	const change = post.metadata;
	const owner =
		change?.owner &&
		state.room?.members.find((member) => member.id === change.owner);
	const assignment =
		activity?.task.latest.id === post.id ? activity : undefined;
	const expanded = state.thread === post.id;
	const parent =
		post.reply_to && thread.find((item) => item.id === post.reply_to);
	const target = parent
		? '↳ @' + parent.author
		: results.length
			? '→ @' + post.target
			: '';
	const label = [
		'@' + post.author,
		change ? (change.report ?? change.kind) : target,
		owner && 'for @' + owner.alias,
		clock(post.time),
		open && 'Open',
		assignment?.status,
		assignment?.delivery && 'notice ' + assignment.delivery,
		!parent &&
			thread.length > 1 &&
			`${thread.length - 1} ${thread.length === 2 ? 'reply' : 'replies'}`,
	]
		.filter(Boolean)
		.join(' · ');
	const row = button(
		'thread:' + post.id,
		(expanded ? '▾ ' : '▸ ') + label,
		() => state.go(state.page, expanded ? undefined : post.id),
		expanded,
	);
	const body = expanded ? entry.detail : post.text;
	return [
		row,
		{
			...text('    ' + body.replaceAll('\n', '\n    ') + '\n'),
			id: 'body:' + post.id,
		},
	];
}

function channel(state: Workspace): ViewNode[] {
	const { page, room, live, member, self, channel } = state;
	if (page.kind === 'create')
		return [
			text('Enter a name below to create a shared room.', 'muted'),
		];
	if (page.kind === 'direct') {
		const items: ViewNode[] = [];
		for (const message of state.messages) {
			const name =
				message.sender === self ? 'You' : peer_name(state, page.peer);
			items.push(
				heading(`  ${name} · ${clock(message.time)}`),
				text(message.text + '\n'),
			);
		}
		if (!items.length)
			items.push(
				text(
					'Only messages sent from Direct messages appear here.',
					'muted',
				),
			);
		return items;
	}
	if (!room || !channel)
		return [
			text(
				'Select a room, create one or choose a direct message recipient.',
				'muted',
			),
		];
	if (page.kind === 'invite') {
		const candidates = state.candidates;
		const items = [
			text(
				'Shares room history without notifying the member.',
				'muted',
			),
		];
		for (const m of candidates)
			items.push(
				button('add:' + m.id, member_label(m), () =>
					state.invite(room, m),
				),
			);
		if (!candidates.length)
			items.push(
				text(
					live
						? 'No other live sessions or agents.'
						: 'Finding peers…',
					'muted',
				),
			);
		return items;
	}
	if (page.kind === 'overview')
		return [
			text(channel.overview({ self, live: () => live }).detail),
		];
	const entries = channel.entries.filter(
		({ post }) => !member || post.sender === member.id,
	);
	if (!entries.length)
		return [
			text(
				member
					? `No posts from @${member.alias}.`
					: 'No shared posts yet. Write a quiet update or start with @name to notify someone.',
				'muted',
			),
		];
	return entries.flatMap((item) => post_row(state, item));
}

function destination(state: Workspace, value: string) {
	if (state.page.kind === 'direct')
		return 'Private · ' + peer_name(state, state.page.peer);
	const { alias, missing } = state.address(value);
	if (missing) return 'Shared · choose a room member';
	return alias
		? `Shared · ${state.thread ? 'reply to' : 'notify'} @${alias}`
		: 'Quiet · #' + state.room?.name;
}

function composer(state: Workspace, width: number): ViewNode[] {
	const { page, room, draft_id: id } = state;
	if (
		page.kind !== 'direct' &&
		page.kind !== 'create' &&
		!(page.kind === 'channel' && room)
	)
		return [];
	const value = state.drafts.get(id) ?? '';
	const naming = page.kind === 'create';
	const direct = page.kind === 'direct';
	const suggestions = state.suggestions;
	const nodes: ViewNode[] = [];
	if (suggestions.length) {
		const selected = suggestions[state.mention] ?? suggestions[0];
		const start = Math.max(0, suggestions.indexOf(selected) - 1);
		for (const alias of suggestions.slice(
			start,
			start + Math.max(1, Math.floor(state.view.height / 5)),
		)) {
			nodes.push(
				button(
					'mention:' + alias,
					'@' + alias,
					() => state.complete(alias),
					alias === selected,
				),
			);
		}
	}
	nodes.push({
		type: 'input',
		id: state.input_id,
		value,
		multiline: !naming,
		title: fit(destination(state, value), width - 8),
		tone: direct ? 'warning' : 'accent',
		placeholder: naming
			? 'Name the room'
			: direct
				? 'Send a private message'
				: state.thread
					? 'Write a reply'
					: width < 48
						? 'Post or @name to notify'
						: 'Post an update · @name or @all to notify',
		on_input: (next) => state.edit(id, next),
		on_submit: (next) => state.submit(id, next),
	});
	return nodes;
}

function header(state: Workspace, width: number) {
	const { room, page, member, narrow } = state;
	const title =
		page.kind === 'direct'
			? 'Private · ' + peer_name(state, page.peer)
			: page.kind === 'create'
				? 'New room'
				: room
					? '#' + room.name + (member ? ' · @' + member.alias : '')
					: 'Choose a room';
	const result: ViewNode[] = [];
	if (member || page.kind !== 'channel')
		result.push(
			button('back', fit('← Back · ' + title, width - 2), () => {
				state.back();
			}),
		);
	else if (narrow)
		result.push(
			button('browse', fit('☰ Rooms · ' + title, width - 2), () =>
				state.browse(),
			),
		);
	else result.push(heading(title));
	if (page.kind === 'direct') {
		result.push(
			button(
				'identity',
				state.show_identity
					? '▾ ' +
							page.peer.kind +
							' · ' +
							page.peer.id +
							' · ' +
							page.peer.workspace
					: '▸ Details',
				() => {
					state.show_identity = !state.show_identity;
				},
			),
		);
	} else if (state.channel && page.kind === 'channel') {
		const summary = state.channel.overview({
			self: state.self,
			live: () => state.live,
		}).label;
		result.push(
			button('overview', '▸ ' + summary, () =>
				state.go({ kind: 'overview' }),
			),
		);
	}
	return { type: 'column' as const, width, children: result };
}

export function workspace_layout(state: Workspace): ViewNode {
	const { room, page, view, narrow } = state;
	const sidebar = narrow
		? view.width
		: Math.min(42, Math.floor(view.width / 3));
	const home = !room && page.kind === 'channel';
	if (narrow && (state.navigation || home))
		return navigation(state, sidebar);
	const width = narrow ? view.width : view.width - sidebar - 2;
	const status = state.sending.has(state.draft_id)
		? 'Sending…'
		: state.notice;
	const writing =
		page.kind === 'direct' || (page.kind === 'channel' && room);
	const hints = state.suggestions.length
		? '↑↓ choose · Tab complete · Esc dismiss'
		: width < 60
			? 'Tab move · ^G rooms · Esc back'
			: writing
				? 'Enter send · Shift+Enter newline · Ctrl+G rooms · Esc back'
				: 'Tab move · Enter select · Ctrl+G rooms · Esc back';
	const children: ViewNode[] = [
		header(state, width),
		{
			type: 'scroll',
			id: state.timeline_id,
			grow: 1,
			height: 0,
			follow: !!writing,
			children: channel(state),
		},
	];
	if (status)
		children.push(
			text(fit(status.replaceAll('\n', ' · '), width), 'muted'),
		);
	children.push(...composer(state, width), text(hints, 'muted'));
	const content: ViewNode = {
		type: 'column',
		id: 'conversation',
		width,
		height: '100%',
		children,
	};
	return narrow
		? content
		: {
				type: 'row',
				width: '100%',
				height: '100%',
				gap: 2,
				children: [navigation(state, sidebar), content],
			};
}
