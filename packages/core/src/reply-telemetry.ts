import type { ChatMessage, ReplyEvent } from './contracts.ts';

// Adds a finished request or tool call to the reply it happened in.
export function record_telemetry(
	reply: ChatMessage,
	event: Extract<ReplyEvent, { type: 'request' | 'tool_end' }>,
) {
	// Assign then read back: `??=` would return the raw object, not the proxy.
	reply.telemetry ??= { requests: [], tools: [] };

	if (event.type === 'request') {
		const { type: _, ...record } = event;
		reply.telemetry.requests.push(record);
	} else {
		// The detail goes to the observability log only.
		const { type: _, detail: __, ...record } = event;
		reply.telemetry.tools.push(record);
	}
}
