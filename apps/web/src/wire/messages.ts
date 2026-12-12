import type { ChatMessage } from '@svarness/core';
import { reply_ms } from '@svarness/view';
import { view_hash } from '../views.ts';
import { create_wire_caches } from './caches.ts';
import type { WireMessage } from './index.ts';

export function wire_messages(
	messages: readonly ChatMessage[],
	{ image_hash, wire_change, message_key } = create_wire_caches(),
): WireMessage[] {
	return messages.map((m) => ({
		key: message_key(m),
		role: m.role,
		text: m.text,
		images: m.images?.map((image) => ({
			name: image.name,
			bytes: image.bytes,
			hash: image_hash(image),
		})),
		changes: m.changes?.map(wire_change),
		commands: m.commands,
		reads: m.reads,
		delivery: m.delivery,
		check: m.check,
		thinking: m.thinking,
		took_ms: m.telemetry && reply_ms(m.telemetry),
		compaction: m.compaction,
		widgets: m.widgets,
		views: m.views?.map((v) => ({
			name: v.name,
			hash: view_hash(v.template),
			data: v.data,
			error: v.error,
		})),
	}));
}
