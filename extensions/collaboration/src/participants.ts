import type { ExtensionContext } from '@svarness/domain/extension-api';
import { everyone } from '@svarness/team';
import {
	alias_base,
	member_label,
	room_roster,
} from './room-view.ts';
import type {
	RoomHost,
	RoomMember,
	RoomParticipant,
	RoomRecord,
} from './types.ts';

function member_alias(room: RoomRecord, name: string) {
	const base = alias_base(name);
	let alias = base;
	let suffix = 2;

	while (
		alias === everyone ||
		room.members.some((item) => item.alias === alias)
	)
		alias = `${base}-${suffix++}`;

	return alias;
}

export async function directory(host: RoomHost, signal: AbortSignal) {
	const peers = await host.peers(signal);
	signal.throwIfAborted();
	const live = new Map<string, RoomParticipant>();

	for (const peer of peers)
		live.set(peer.id, { ...peer, kind: 'session' });

	for (const agent of host.agents()) live.set(agent.id, agent);

	return live;
}

export async function edit_members(
	host: RoomHost,
	room: RoomRecord,
	action: 'invite' | 'remove',
	alias: string,
	ctx: ExtensionContext,
) {
	const adding = action === 'invite';
	const live = adding ? await directory(host, ctx.signal) : undefined;
	const choices: RoomMember[] = [];

	if (live) {
		for (const member of live.values()) {
			if (room.members.some((m) => m.id === member.id)) continue;
			choices.push({
				...member,
				alias: member_alias(room, alias || member.name),
			});
		}
	} else
		choices.push(
			...room.members.filter((m) => m.id !== room.coordinator),
		);

	if (!choices.length)
		return adding
			? 'No other live agents or sessions to invite.'
			: 'No invited members to remove.';
	const name = !adding && alias.replace(/^@/, '');

	const selected =
		name ||
		(await ctx.ui.panel({
			kind: 'pick',
			title: (adding ? 'Invite to ' : 'Remove from ') + room.name,
			options: choices.map((item) => ({
				id: item.id,
				label: member_label(item),
			})),
		}));

	if (!selected || ctx.signal.aborted) return;

	const member = choices.find((item) =>
		name ? item.alias === name : item.id === selected,
	);

	if (!member) return `No removable @${name} in ${room.name}.`;

	if (live) {
		host.store.invite(room.id, member);

		return room_roster(
			{ ...room, members: [...room.members, member] },
			host.self().id,
			live,
		);
	}

	host.store.remove(room.id, member.id);

	return `Removed @${member.alias} from ${room.name}.`;
}
