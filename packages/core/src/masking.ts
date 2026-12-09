// Masking secrets in what the model reads. Detection lives in
// @svarness/local; the model applies the mask to every tool result.
import type { ChatMessage } from './contracts.ts';

// Replaces likely secrets in text with markers; `count` is how many.
export type SecretMask = (text: string) => {
	text: string;
	count: number;
};

const marker_start = '[REDACTED:';

// What a masked value becomes: `[REDACTED:GitHub Token]`.
export const mask_marker = (label: string) =>
	`${marker_start}${label}]`;

// How many masked-value markers the text holds.
export const marker_count = (text: string) =>
	text.split(marker_start).length - 1;

// Secrets masked in the tool results of these messages.
export const masked_in = (messages: readonly ChatMessage[]) =>
	messages.reduce(
		(sum, message) =>
			sum +
			(message.telemetry?.tools ?? []).reduce(
				(calls, tool) => calls + (tool.masked ?? 0),
				0,
			),
		0,
	);
