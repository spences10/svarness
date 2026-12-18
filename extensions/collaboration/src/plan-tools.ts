import type { ExtensionJsonObject, ExtensionTool } from 'svarness';
import { assignment_guidance, publish_plan } from './delivery.ts';
import { room_plan } from './plan.ts';
import {
	report_kinds,
	type PlanChange,
	type RoomHost,
	type RoomRecord,
} from './types.ts';

const field = (description: string) => ({
	type: 'string',
	description,
});
const room_parameter = field('Full room ID returned by room_plan.');

function member_room(host: RoomHost, session: string, id: unknown) {
	const room = host.store.list(session).find((r) => r.id === id);
	if (!room)
		throw new Error('Room unavailable. List your rooms again.');
	return room;
}

function inspect_plan(
	host: RoomHost,
	room: RoomRecord,
	item?: string,
) {
	const posts = host.store.history(room.id);
	const { items, review } = room_plan(posts);
	const info = {
		room: room.id,
		name: room.name,
		caller: host.self().id,
		coordinator: room.coordinator,
		members: room.members.map(({ id, alias, kind }) => ({
			id,
			alias,
			kind,
		})),
	};

	if (item !== undefined) {
		const found = items.get(item);
		if (!found) throw new Error('Unknown plan item in this room.');
		const ids = new Set(found.versions.map((post) => post.id));
		for (const post of found.versions)
			if (post.reply_to) ids.add(post.reply_to);
		const history = posts.filter((post) => {
			if (ids.has(post.id)) return true;
			if (post.metadata || !post.reply_to || !ids.has(post.reply_to))
				return false;
			ids.add(post.id);
			return true;
		});
		return {
			...info,
			item,
			kind: found.kind,
			owner: found.owner,
			current: found.latest.id,
			version: found.version,
			history,
			review: review.get(item),
		};
	}

	return {
		...info,
		items: [...items.values()].map(
			({
				id,
				kind,
				owner,
				depends,
				latest,
				version,
				last_report,
			}) => ({
				id,
				kind,
				owner,
				depends,
				text: latest.text,
				version,
				last_report,
				author: latest.sender,
				review: review.get(id),
			}),
		),
	};
}

function read_room_plan(
	host: RoomHost,
	session: string,
	args: ExtensionJsonObject,
) {
	if (args.room === undefined && args.item === undefined) {
		const { current, rooms } = host.store.selection(session);
		return {
			caller: session,
			selected: current?.id,
			rooms: rooms.map(({ id, name, coordinator }) => ({
				id,
				name,
				coordinator,
			})),
		};
	}
	const room = member_room(host, session, args.room);
	if (args.item !== undefined && typeof args.item !== 'string')
		throw new Error('Use a plan item ID.');
	return inspect_plan(host, room, args.item);
}

function required_text(value: unknown, field: string) {
	if (typeof value !== 'string' || !value.trim())
		throw new Error('Provide ' + field + '.');
	return value.trim();
}

function member_id(room: RoomRecord, value: unknown) {
	if (!room.members.some((m) => m.id === value))
		throw new Error('Use the current member ID from room_plan.');
	return required_text(value, 'member ID');
}

async function assign_task(
	host: RoomHost,
	session: string,
	args: ExtensionJsonObject,
	signal: AbortSignal,
) {
	const room = member_room(host, session, args.room);
	const plan = room_plan(host.store.history(room.id));
	const owner = member_id(room, args.owner);
	const text = required_text(args.task, 'task');
	const depends = args.depends ?? [];
	if (
		!Array.isArray(depends) ||
		!depends.every((key) => {
			const item = plan.items.get(key);
			return item && item.kind !== 'goal';
		})
	)
		throw new Error(
			'Use task, question or decision IDs from this room as dependencies.',
		);
	const change: PlanChange = {
		kind: 'task',
		owner,
		depends: [...new Set<string>(depends)],
	};
	const { post, delivery } = await publish_plan(
		host,
		room,
		plan,
		{ change, text },
		signal,
	);
	return {
		task: post.id,
		version: post.id,
		owner,
		delivery: delivery || 'Assigned to yourself',
	};
}

async function report_task(
	host: RoomHost,
	session: string,
	args: ExtensionJsonObject,
	signal: AbortSignal,
) {
	const room = member_room(host, session, args.room);
	const plan = room_plan(host.store.history(room.id));
	const task = plan.items.get(required_text(args.task, 'task ID'));
	if (task?.kind !== 'task')
		throw new Error('Choose a task in this room.');
	if (task.owner !== session)
		throw new Error(
			'Only the assigned owner can report against this task.',
		);
	if (task.version !== args.version)
		throw new Error(
			'Task or dependencies changed. Read room_plan again.',
		);
	const report = report_kinds.find((kind) => kind === args.status);
	if (!report) throw new Error('Choose a report status.');
	let text = required_text(args.summary, 'summary');
	if (report === 'verified' || args.evidence !== undefined)
		text += '\nEvidence: ' + required_text(args.evidence, 'evidence');
	const change: PlanChange = {
		kind: 'task',
		item: task.id,
		owner: session,
		depends: task.depends,
		report,
		based_on: task.version,
	};
	if (args.notify !== undefined)
		change.notify = member_id(room, args.notify);
	const { post, delivery } = await publish_plan(
		host,
		room,
		plan,
		{ change, text, reply_to: task.latest.id },
		signal,
	);
	return {
		task: task.id,
		version: post.id,
		status: report,
		delivery: delivery || 'Saved without notification',
	};
}

type PlanOperation = (
	host: RoomHost,
	session: string,
	args: ExtensionJsonObject,
	signal: AbortSignal,
) => unknown;

const plan_definitions: (Omit<ExtensionTool, 'run'> & {
	run: PlanOperation;
})[] = [
	{
		name: 'room_plan',
		description:
			'List your rooms, or supply a room ID for its shared plan, owners, dependencies and changes requiring review. Add an item ID for history and proposals. ' +
			assignment_guidance,
		parameters: {
			type: 'object',
			properties: {
				room: room_parameter,
				item: field('Plan item ID within that room.'),
			},
		},
		run: read_room_plan,
	},
	{
		name: 'room_assign',
		description:
			'Assign a new shared task to a room member. Notifies that owner, or queues it for reconnect. Read room_plan first; dependencies record what changes require review, not execution order.',
		parameters: {
			type: 'object',
			properties: {
				room: room_parameter,
				owner: field('Full member ID from room_plan.'),
				task: field(
					'Self-contained task and expected result. Visible to room members.',
				),
				depends: {
					type: 'array',
					items: { type: 'string' },
					description:
						'Task, question or decision IDs this task depends on.',
				},
			},
			required: ['room', 'owner', 'task'],
		},
		run: assign_task,
	},
	{
		name: 'room_report',
		description:
			'Share a consolidated report for your assigned task. Passive unless notify specifies a member to wake. A verified report clears review. Do not copy private worker messages.',
		parameters: {
			type: 'object',
			properties: {
				room: room_parameter,
				task: field('Task ID from room_plan.'),
				version: field('Current task version from room_plan.'),
				status: { type: 'string', enum: report_kinds },
				summary: field('Finding or blocker and next step.'),
				evidence: field('Checks or sources; required for verified.'),
				notify: field(
					'Optional member ID for a directed request or handoff.',
				),
			},
			required: ['room', 'task', 'version', 'status', 'summary'],
		},
		run: report_task,
	},
];

export const plan_tool_names = plan_definitions.map(
	(tool) => tool.name,
);

export function plan_tools(host: RoomHost): ExtensionTool[] {
	const session = host.self().id;
	const lifetime = host.lifetime();
	if (lifetime.aborted || !host.store.list(session).length) return [];

	function bind(run: PlanOperation): ExtensionTool['run'] {
		return async (args, signal) => {
			const active = AbortSignal.any([signal, lifetime]);
			active.throwIfAborted();
			try {
				if (host.self().id !== session)
					throw new Error('Session changed.');
				return {
					text: JSON.stringify(
						await run(host, session, args, active),
					),
				};
			} catch (error) {
				active.throwIfAborted();
				return {
					text:
						error instanceof Error ? error.message : String(error),
					is_error: true,
				};
			}
		};
	}

	return plan_definitions.map(({ run, ...tool }) => ({
		...tool,
		inherit: false,
		run: bind(run),
	}));
}
