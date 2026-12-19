import type { ReplyEvent } from '@svarness/domain';

export const tool = (
	name: string,
	ended_at: number,
	duration: number,
	error?: string,
	label?: string,
): ReplyEvent => ({
	type: 'tool_end',
	call_id: `${name}-${ended_at}`,
	name,
	started_at: ended_at - duration,
	ended_at,
	is_error: !!error,
	result_bytes: 1,
	detail: { arguments: '{}', output: error ?? 'ok', label },
});
