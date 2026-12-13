import { append_command } from './command-run.ts';
import type {
	ChatMessage,
	ReplyEvent,
	ToolDetail,
} from './contracts.ts';
import { max_output_chars, max_script_chars } from './limits.ts';

function tool_display(
	detail: ToolDetail,
	redact: (text: string) => string,
) {
	try {
		return {
			script:
				detail.script &&
				redact(detail.script).slice(0, max_script_chars),
			output: redact(detail.output).slice(0, max_output_chars),
		};
	} catch {
		// A failed redaction must not expose the raw call or stop the reply.
		return { output: 'Tool details unavailable.' };
	}
}

// Adds a finished request or tool call to the reply it happened in.
export function record_telemetry(
	reply: ChatMessage,
	event: Extract<ReplyEvent, { type: 'request' | 'tool_end' }>,
	redact: (text: string) => string = (text) => text,
) {
	// Assign then read back: `??=` would return the raw object, not the proxy.
	reply.telemetry ??= { requests: [], tools: [] };

	if (event.type === 'request') {
		const { type: _, ...record } = event;
		reply.telemetry.requests.push(record);

		return;
	}

	const { type: _, detail, ...record } = event;
	reply.telemetry.tools.push(record);

	// Reuse the output fold, not the shell runner or its telemetry.
	if (
		detail &&
		(record.name === 'codemode' || record.name.startsWith('mcp__'))
	)
		append_command(reply, {
			command: record.name,
			tool: record.name,
			cwd: '',
			status: 'done',
			exit_code: record.is_error ? 1 : 0,
			started_at: record.started_at,
			ended_at: record.ended_at,
			...tool_display(detail, redact),
		});
}
