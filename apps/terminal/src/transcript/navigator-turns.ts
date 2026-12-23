import { chip_label, composer_command } from '@svarness/core';
import type { ChatMessage, CommandRun } from '@svarness/domain';
import {
	change_tone,
	opens_failed,
	team_message_title,
	user_message_parts,
} from '@svarness/presentation';

export type NavigatorTurn = {
	/** Index of the prompt in display_messages, not the turn ordinal. */
	index: number;
	prompt: string;
	kind: 'prompt' | 'edited' | 'failed' | 'error';
	elapsed_ms?: number;
	files: string[];
};

function prompt_summary(message: ChatMessage) {
	const prompt = user_message_parts(message)
		.map(({ text, team }) =>
			team ? team_message_title(team, (s) => s.length) : text,
		)
		.join(' ')
		.trim()
		.replace(/\s+/gu, ' ');

	const image = message.images?.[0];

	return prompt || (image ? chip_label(0, image.name) : 'Prompt');
}

function summarize(
	messages: readonly ChatMessage[],
	index: number,
	end: number,
): NavigatorTurn {
	const files = new Set<string>();
	let error = false;
	let failed = false;
	let first = Infinity;
	let last = -Infinity;

	function span({
		started_at,
		ended_at,
	}: Pick<CommandRun, 'started_at' | 'ended_at'>) {
		if (started_at === undefined || ended_at === undefined) return;
		first = Math.min(first, started_at);
		last = Math.max(last, ended_at);
	}

	// Keep streaming text and command output out of the reactive dependencies.
	for (let i = index; i < end; i++) {
		const message = messages[i];

		if (i !== index && message.role === 'user') continue;

		for (const change of message.changes ?? []) {
			if (change.status === 'applied') files.add(change.path);
			else if (change_tone(change.status) === 'danger') error = true;
		}

		if (message.reads?.some((read) => read.failed)) error = true;

		if (message.check && message.check.exitCode !== 0) failed = true;

		for (const run of message.commands ?? []) {
			span(run);

			if (!opens_failed(run)) continue;

			if (run.tool) error = true;
			else failed = true;
		}

		const { telemetry, saved_request } = message;

		const requests =
			telemetry?.requests ?? (saved_request ? [saved_request] : []);

		for (const request of requests) {
			span(request);

			if (request.error || request.stop_reason === 'error')
				error = true;
		}

		for (const tool of telemetry?.tools ?? []) {
			span(tool);

			if (!tool.is_error) continue;

			if (tool.name === 'run_command') failed = true;
			else error = true;
		}
	}

	return {
		index,
		prompt: prompt_summary(messages[index]),
		kind: error
			? 'error'
			: failed
				? 'failed'
				: files.size
					? 'edited'
					: 'prompt',
		...(last >= first && { elapsed_ms: last - first }),
		files: [...files],
	};
}

export function navigator_turns(
	messages: readonly ChatMessage[],
): NavigatorTurn[] {
	const turns: NavigatorTurn[] = [];
	let start: number | undefined;

	for (const [index, message] of messages.entries()) {
		if (message.role !== 'user' || composer_command(message))
			continue;

		if (start !== undefined)
			turns.push(summarize(messages, start, index));
		start = index;
	}

	if (start !== undefined)
		turns.push(summarize(messages, start, messages.length));

	return turns;
}
