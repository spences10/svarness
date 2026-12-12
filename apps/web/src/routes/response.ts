import type { JsonValue } from '@svarness/core';

export type Routed = { status: number; type: string; body: string };

export const plain_text_type = 'text/plain; charset=utf-8';

export const route_error = (
	message: string,
	status: number,
): Routed => ({
	status,
	type: plain_text_type,
	body: message + '\n',
});

export const route_json = (
	value: JsonValue,
	status = 200,
): Routed => ({
	status,
	type: 'application/json',
	body: JSON.stringify(value),
});
