import { expect, test } from 'vite-plus/test';
import type { ChatMessage, ToolRecord } from './contracts.ts';
import { marker_count, mask_marker, masked_in } from './masking.ts';

const tool = (masked?: number): ToolRecord => ({
	call_id: 'c',
	name: 'read',
	started_at: 0,
	ended_at: 1,
	is_error: false,
	result_bytes: 1,
	...(masked !== undefined && { masked }),
});

test('masked_in adds up the masked secrets of every reply', () => {
	const messages: ChatMessage[] = [
		{ role: 'user', text: 'hi' },
		{
			role: 'assistant',
			text: 'a',
			telemetry: { requests: [], tools: [tool(2), tool()] },
		},
		{ role: 'assistant', text: 'b' },
		{
			role: 'assistant',
			text: 'c',
			telemetry: { requests: [], tools: [tool(1)] },
		},
	];

	expect(masked_in(messages)).toBe(3);
	expect(masked_in([])).toBe(0);
});

test('marker_count counts the markers masking produces', () => {
	const text = `a ${mask_marker('GitHub Token')} b ${mask_marker('JWT')}`;

	expect(marker_count(text)).toBe(2);
	expect(marker_count('[REDACTED] plain')).toBe(0);
});
