import type { ViewAction, ViewNode } from 'svarness';
import { room_activity } from './activity.ts';
import {
	compact_id,
	member_detail,
	member_label,
} from './room-view.ts';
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
): ViewNode => ({ type: 'button', id, label, on_press });

const heading = (label: string) => text(label, 'accent', true);
const rule: ViewNode = { type: 'divider' };

const clock = (time: number) =>
	new Date(time).toTimeString().slice(0, 5);

function navigation(state: Workspace, width: number): ViewNode {
	const { rooms, room, page, self, live } = state;
	const items = [heading('ROOMS')];
	const names = Map.groupBy(rooms, (r) => r.name);

	for (const item of rooms) {
		const suffix =
			names.get(item.name)!.length > 1
				? ' · ' + compact_id(item.id)
				: '';

		const mark =
			item.id === room?.id && page.kind !== 'direct' ? '◆' : '#';

		items.push(
			button('room:' + item.id, `${mark} ${item.name}${suffix}`, () =>
				state.select(item.id),
			),
		);
	}

	items.push(
		button('new', '+ New room', () => state.go({ kind: 'create' })),
	);

	if (room) {
		items.push(rule, heading('MEMBERS'));

		for (const member of room_activity(room, self, live)) {
			const { id, alias, presence, agent_status } = member;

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

			items.push(
				button('member:' + id, `${dot} @${alias}${suffix}`, () =>
					state.go({ kind: 'channel', member: id }),
				),
			);
		}

		items.push(
			button('invite', '+ Invite', () =>
				state.go({ kind: 'invite' }),
			),
		);
	}

	items.push(rule, heading('DIRECT MESSAGES'));

	const peers = [...(live?.values() ?? [])].filter(
		(peer) => peer.id !== self,
	);

	for (const peer of peers) {
		const mark =
			page.kind === 'direct' && peer.id === page.peer.id ? '◆' : '●';

		items.push(
			button(
				'direct:' + peer.id,
				`${mark} ${peer.name} · ${compact_id(peer.id)}`,
				() => state.go({ kind: 'direct', peer }),
			),
		);
	}

	if (!peers.length)
		items.push(
			text(live ? 'No live peers' : 'Finding peers…', 'muted'),
		);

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
	const { post, results, activity, open } = entry;
	const change = post.metadata;
	const delivery = results.length ? '@' + post.target : undefined;
	const owner =
		change?.owner &&
		state.room?.members.find((member) => member.id === change.owner);
	const assignment =
		activity?.task.latest.id === post.id ? activity : undefined;

	const label = [
		'@' + post.author,
		change
			? (change.report ?? change.kind)
			: delivery && '→ ' + delivery,
		owner && 'for @' + owner.alias,
		clock(post.time),
		post.reply_to && '↳ reply',
		open && 'Open',
		assignment?.status,
		assignment?.delivery && 'notice ' + assignment.delivery,
	]
		.filter(Boolean)
		.join(' · ');

	return [
		button('thread:' + post.id, label, () =>
			state.go(state.page, post.id),
		),
		{ ...text('  ' + post.text + '\n'), id: 'body:' + post.id },
	];
}

function channel(state: Workspace): ViewNode[] {
	const { page, room, live, member, entry, self, channel } = state;

	if (page.kind === 'create')
		return [
			heading('New room'),
			text('Enter a name below to create a shared room.', 'muted'),
		];

	if (page.kind === 'direct') {
		const items = [text(member_detail(page.peer), 'muted')];

		for (const message of state.messages) {
			items.push(
				heading(
					`${message.sender === self ? 'You' : page.peer.name} · ${clock(message.time)}`,
				),
				text(message.text),
			);
		}

		if (!state.messages.length)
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
			heading('Choose a room'),
			text(
				'Select a room or create one to start a conversation. You can also message a live session or agent directly.',
				'muted',
			),
		];

	if (page.kind === 'invite') {
		const candidates = state.candidates;

		return [
			heading('Invite to #' + room.name),
			text(
				'Shares room history without notifying the member.',
				'muted',
			),
			...candidates.map((m) =>
				button('add:' + m.id, member_label(m), () =>
					state.invite(room, m),
				),
			),
			...(!candidates.length
				? [
						text(
							live
								? 'No other live sessions or agents.'
								: 'Finding peers…',
							'muted',
						),
					]
				: []),
		];
	}

	const overview = channel.overview({ self, live: () => live });

	if (page.kind === 'overview')
		return [heading('Room overview'), text(overview.detail)];

	if (entry)
		return [
			heading('Thread · reply to @' + entry.post.author),
			text(entry.detail),
		];

	const entries = channel.entries.filter(
		({ post }) => !member || post.sender === member.id,
	);

	const rows = entries.flatMap((item) => post_row(state, item));

	if (!entries.length)
		rows.push(
			text(
				member
					? `No posts from @${member.alias}.`
					: 'No shared posts yet. Write a quiet update below or start with @name to notify someone.',
				'muted',
			),
		);

	return [
		button('overview', 'Overview · ' + overview.label, () =>
			state.go({ kind: 'overview' }),
		),
		...rows,
	];
}

function destination(state: Workspace, value: string) {
	if (state.page.kind === 'create') return 'Room name';

	if (state.page.kind === 'direct')
		return `Private · notify ${state.page.peer.name} · ${compact_id(state.page.peer.id)}`;
	const suggestions = state.suggestions;

	if (suggestions.length)
		return (
			'Tab → @' +
			suggestions[0] +
			(suggestions.length > 1
				? ' · ' + (suggestions.length - 1) + ' more'
				: '')
		);
	const { alias, missing } = state.address(value);

	if (missing) return 'Unknown recipient · check the room members';

	return alias
		? `Shared · ${state.thread ? 'reply to' : 'notify'} @${alias}`
		: 'Shared · nobody notified';
}

function member_placeholder(state: Workspace) {
	if (state.member) return 'Message #' + state.room?.name;

	return state.view.width < 80
		? 'Post or @name to notify'
		: 'Quiet post · @name or @all to notify';
}

function composer(state: Workspace): ViewNode[] {
	const { page, room, draft_id: id } = state;

	if (!(
		page.kind === 'direct' ||
		page.kind === 'create' ||
		(page.kind === 'channel' && room)
	))
		return [];
	const value = state.drafts.get(id) ?? '';

	const placeholder =
		page.kind === 'create'
			? 'Name the room'
			: page.kind === 'direct'
				? 'Send a private message'
				: state.thread
					? 'Write a reply'
					: member_placeholder(state);

	return [
		rule,
		text(
			destination(state, value),
			page.kind === 'direct' ? 'warning' : 'accent',
		),
		{
			type: 'input',
			id: state.input_id,
			value,
			placeholder,
			on_input(next) {
				state.drafts.set(id, next);
				state.notice = '';
			},
			on_submit: (next) => state.submit(id, next),
		},
	];
}

export function workspace_layout(state: Workspace): ViewNode {
	const { room, page, view, member } = state;
	const narrow = view.width < 68;

	const sidebar = narrow
		? view.width
		: Math.min(32, Math.floor(view.width / 3));

	const home = !room && page.kind === 'channel';
	const back = state.thread || member || page.kind !== 'channel';

	const title =
		page.kind === 'direct'
			? 'Private · ' + page.peer.name
			: page.kind === 'create'
				? 'Create room'
				: room
					? '#' + room.name + (member ? ' · @' + member.alias : '')
					: 'Collaboration';

	const nav = navigation(state, sidebar);

	const header = back
		? button('back', '← Back  ·  ' + title, () => {
				state.back();
			})
		: narrow
			? button('browse', '☰ Rooms  ·  ' + title, () =>
					state.browse(),
				)
			: heading(title);

	const status = state.sending.has(state.draft_id)
		? 'Sending…'
		: state.notice;

	const content: ViewNode = {
		type: 'column',
		id: 'conversation',
		width: narrow ? '100%' : 0,
		grow: 1,
		height: '100%',
		children: [
			header,
			rule,
			{
				type: 'scroll',
				id: state.timeline_id,
				grow: 1,
				height: 0,
				children: channel(state),
			},
			...(status
				? [
						{
							...text(status.replaceAll('\n', ' · '), 'muted'),
							height: 1,
						},
					]
				: []),
			...composer(state),
			text(
				narrow || view.width - sidebar < 57
					? 'Tab move · Enter send · ^G rooms'
					: 'Tab move · Enter select/send · Ctrl+G rooms · Esc back',
				'muted',
			),
		],
	};

	if (narrow) return state.navigation || home ? nav : content;

	return {
		type: 'row',
		width: '100%',
		height: '100%',
		gap: 1,
		children: [nav, content],
	};
}
