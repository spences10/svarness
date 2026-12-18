import type { ExtensionJsonObject, ExtensionTool } from 'svarness';
import type { RoomHost } from './types.ts';
import type { ActivityReference } from './worker-activity.ts';

export type RoomToolDefinition = Omit<ExtensionTool, 'run'> & {
	run: (
		host: RoomHost,
		session: string,
		args: ExtensionJsonObject,
		signal: AbortSignal,
		reference?: ActivityReference,
	) => unknown;
};

export const field = (description: string) => ({
	type: 'string',
	description,
});
export const room_parameter = field(
	'Full room ID returned by room_plan.',
);

export function member_room(
	host: RoomHost,
	session: string,
	id: unknown,
) {
	const room = host.store.list(session).find((r) => r.id === id);
	if (!room)
		throw new Error('Room unavailable. List your rooms again.');
	return room;
}

export function required_text(value: unknown, field: string) {
	if (typeof value !== 'string' || !value.trim())
		throw new Error('Provide ' + field + '.');
	return value.trim();
}
