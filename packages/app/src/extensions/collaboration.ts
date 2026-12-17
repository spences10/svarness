import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionSession,
} from '@svarness/domain/extension-api';
import { peer_identity } from '@svarness/local';
import { coordinator, everyone } from '@svarness/team';
import * as v from 'valibot';
import { command_info, room_commands } from './commands.ts';
import type { CommandSession } from './session.ts';

type Participant = {
	kind: 'agent' | 'session';
	id: string;
	name: string;
	workspace?: string;
};

type Room = { name: string; members: Map<string, Participant> };

type Rooms = { current?: Room; named: Map<string, Room> };

const room_key = ({ kind, id }: Participant) => `${kind}:${id}`;

const room_label = ({ kind, name, workspace, id }: Participant) =>
	kind === 'agent'
		? `Agent · ${name}`
		: `Session · ${name} · ${id} · ${workspace}`;

function room_roster({ name, members }: Room) {
	return [
		`Room: ${name}`,
		`@${coordinator} · this session`,
		...Array.from(
			members,
			([alias, member]) => `@${alias} · ${room_label(member)}`,
		),
		`@${everyone} · everyone listed above`,
		'/room invite · /room remove @name · /room @name message',
	].join('\n');
}

function room_alias(room: Room, name: string) {
	const base =
		name.trim().replace(/^@/, '').replace(/\s+/g, '-') || 'session';

	let alias = base;
	let suffix = 2;

	while (
		alias === coordinator ||
		alias === everyone ||
		room.members.has(alias)
	)
		alias = `${base}-${suffix++}`;

	return alias;
}

async function invite(
	room: Room,
	alias: string,
	ctx: ExtensionContext,
	session: ExtensionSession,
	host: CommandSession,
) {
	const candidates: Participant[] = [];

	for (const agent of host.team?.team?.agents ?? [])
		if (agent.accepts_messages)
			candidates.push({
				kind: 'agent',
				name: agent.name,
				id: agent.name,
			});

	if (session.peers) {
		const peers = v.parse(
			v.array(peer_identity),
			JSON.parse(await session.peers.list()),
		);

		for (const peer of peers)
			candidates.push({ kind: 'session', ...peer });
	}

	const existing = new Set(
		Array.from(room.members.values(), room_key),
	);

	const options = candidates.flatMap((member) => {
		const id = room_key(member);

		if (existing.has(id)) return [];
		const label = '@' + room_alias(room, alias || member.name);

		return [{ id, label: label + ' · ' + room_label(member) }];
	});

	if (!options.length)
		return 'No other live agents or sessions to invite.';

	const picked = await ctx.ui.panel({
		kind: 'pick',
		title: `Invite to ${room.name}`,
		options,
	});

	const member = candidates.find((item) => room_key(item) === picked);

	if (!member || ctx.signal.aborted) return;
	room.members.set(room_alias(room, alias || member.name), member);

	return room_roster(room);
}

async function send_room(
	room: Room,
	alias: string,
	body: string,
	session: ExtensionSession,
	host: CommandSession,
) {
	const targets = [coordinator, ...room.members.keys()].filter(
		(name) => alias === everyone || name === alias,
	);

	if (!targets.length)
		return `No @${alias} in ${room.name}.\n${room_roster(room)}`;

	if (!body) return `Use /room @${alias} <message>.`;
	const text = `[Room ${room.name} · @${alias}] ${body}`;

	async function deliver(name: string) {
		const member = room.members.get(name);

		try {
			if (name === coordinator) host.chat.enqueue(text, [], 'steer');
			else if (member?.kind === 'agent' && session.agents)
				await session.agents.send(member.id, text);
			else if (member?.kind === 'session' && session.peers)
				await session.peers.send(member.id, text);
			else return `@${name}: unavailable`;

			return `@${name}: sent`;
		} catch (error) {
			return `@${name}: ${error instanceof Error ? error.message : String(error)}`;
		}
	}

	return (await Promise.all(targets.map(deliver))).join('\n');
}

export function collaboration_registration(
	current: () => CommandSession | undefined,
) {
	return (api: ExtensionApi) => {
		const sessions = new Map<string, Rooms>();

		api.register_command({
			...command_info(room_commands[0]),
			run(args, ctx) {
				const host = current();
				const { session } = ctx;
				const id = session?.id();

				if (!session || !host || !id)
					return 'Rooms need a live session.';

				if (!session.agents && !session.peers)
					return 'Enable Agents in F2 → Extensions, then run /reload.';
				const rooms: Rooms = sessions.get(id) ?? { named: new Map() };
				const input = args.trim();
				const [action] = input.split(/\s+/, 1);
				const rest = input.slice(action.length).trim();

				if (
					input &&
					!action.startsWith('@') &&
					action !== 'invite' &&
					action !== 'remove'
				) {
					rooms.current = rooms.named.get(input) ?? {
						name: input,
						members: new Map(),
					};
					rooms.named.set(input, rooms.current);
					sessions.set(id, rooms);
				}

				const room = rooms.current;

				if (!room)
					return 'Open a room with /room <name>. Example: /room release';

				if (action === 'invite')
					return invite(room, rest, ctx, session, host);

				if (action === 'remove') {
					const alias = rest.replace(/^@/, '');

					return room.members.delete(alias)
						? room_roster(room)
						: `No removable @${alias} in ${room.name}.`;
				}

				if (action.startsWith('@'))
					return send_room(
						room,
						action.slice(1),
						rest,
						session,
						host,
					);

				return room_roster(room);
			},
		});
	};
}
