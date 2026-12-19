import type { Conversation } from '@svarness/core';
import type { Turn } from '@svarness/domain';
import type {
	ExtensionCaptureOptions,
	ExtensionCaptureResult,
} from '@svarness/domain/harness-api';
import {
	argv_schema,
	case_name_pattern,
	cases_folder,
	start_patch,
	write_case,
	type CaseFile,
} from '@svarness/eval-case';
import { redact_text } from '@svarness/local';
import type { Redact } from '@svarness/observability';
import { clip_line } from '@svarness/presentation';
import { relative } from 'node:path';
import * as v from 'valibot';
import type { AppServices } from '../services.ts';

export const case_name_of = (text: string, redact?: Redact) =>
	case_label(text, redact)
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/, '') || 'case';

const no_changes =
	'No turn has changed files yet. Only recorded edits still applied count, not shell writes.';

function case_label(text: string, redact?: Redact) {
	try {
		return redact ? redact(text) : redact_text(text).text;
	} catch {
		return '[hidden]';
	}
}

export function eval_turns(
	history: readonly Turn[],
	redact?: Redact,
) {
	const turns = history.filter((turn) => turn.changes_applied);

	if (!turns.length) return [];

	try {
		const mask = redact?.snapshot?.() ?? redact;

		return turns.map((turn) => ({
			turn: turn.index + 1,
			preview: clip_line(case_label(turn.user_text, mask), 80),
		}));
	} catch {
		throw new Error('Could not mask the prompt previews.');
	}
}

function selected_turn(turns: readonly Turn[], number?: number) {
	if (
		number !== undefined &&
		(!Number.isSafeInteger(number) || number < 1)
	)
		throw new Error('Choose a positive turn number.');

	const turn =
		number === undefined
			? turns.findLast((t) => t.changes_applied)
			: turns[number - 1];

	if (turn?.changes_applied) return turn;

	if (number === undefined) throw new Error(no_changes);

	throw new Error(
		`Turn ${number} has no recorded edits still applied.`,
	);
}

const completed_turns = (chat: Conversation) =>
	chat.phase === 'replying' ? chat.turns.slice(0, -1) : chat.turns;

export function replay_turns(chat: Conversation): string {
	const turns = eval_turns(completed_turns(chat), chat.redact);

	return turns.length
		? [
				'File changes by user turn',
				...turns.map(({ turn, preview }) => `${turn} · ${preview}`),
			].join('\n')
		: no_changes;
}

type NamedCase = ExtensionCaptureOptions & { name: string };

export async function capture_turn(
	chat: Conversation,
	workspace: string,
	options: NamedCase,
	signal?: AbortSignal,
): Promise<string> {
	if (chat.phase === 'replying' && chat.turns.at(-1)?.changes_applied)
		throw new Error(
			'This turn already changed files. Save the case in a new turn.',
		);

	const selected = selected_turn(completed_turns(chat), options.turn);

	const saved = await save_case(
		chat,
		selected,
		options,
		workspace,
		signal,
	);

	return JSON.stringify({
		...saved,
		untracked: saved.untracked.slice(0, 8),
		untracked_total: saved.untracked.length,
		note: 'Approximate start: later commits, missing history and unrecorded writes may affect replay. Review the saved files for secrets before sharing or running.',
		check_status: saved.check
			? 'Check saved, not run.'
			: 'No check saved.',
	});
}

export async function save_requested_case(
	options: ExtensionCaptureOptions,
	chat: Conversation,
	services:
		| Pick<AppServices, 'workspace' | 'session_title'>
		| undefined,
	signal: AbortSignal,
): Promise<ExtensionCaptureResult> {
	signal.throwIfAborted();

	if (!services) throw new Error('Eval cases are unavailable.');

	if (chat.phase !== 'idle')
		throw new Error('Finish the current turn before saving a case.');

	const turn = selected_turn(chat.turns, options.turn);

	const name =
		options.name ??
		case_name_of(
			services.session_title()?.title ?? turn.user_text,
			chat.redact,
		);

	return save_case(
		chat,
		turn,
		{ ...options, name },
		services.workspace,
		signal,
	);
}

async function save_case(
	chat: Conversation,
	turn: Turn,
	{ name, argv }: NamedCase,
	workspace: string,
	signal?: AbortSignal,
): Promise<ExtensionCaptureResult> {
	if (!v.is(v.string(), name) || !case_name_pattern.test(name))
		throw new Error('Supply a valid case name.');

	if (
		argv !== undefined &&
		(!v.is(argv_schema, argv) ||
			!argv[0].trim() ||
			argv.some((arg) => arg.includes('\0')))
	)
		throw new Error('Supply a check command with no NULs in argv.');

	const later = chat.messages.slice(turn.at_message);

	const changes = later
		.flatMap((m) => m.changes ?? [])
		.filter((c) => c.status === 'applied' || c.status === 'reverted');

	try {
		const { commit, patch, files, outside, untracked, excluded } =
			await start_patch(workspace, changes);

		const body: CaseFile = {
			prompt: turn.user_text,
			base: { commit, ...(patch.length && { patch: 'start.patch' }) },
			checks: argv ? [{ name: 'test', argv }] : [],
		};

		const redact: Redact | undefined = chat.redact;
		const snapshot = redact?.snapshot?.() ?? redact;
		const mask = (text: string) => case_label(text, snapshot);
		signal?.throwIfAborted();

		const { dir } = await write_case(
			cases_folder(workspace),
			name,
			body,
			patch,
		);

		signal?.throwIfAborted();

		return {
			name: mask(name),
			dir: mask(relative(workspace, dir)),
			turn: turn.index + 1,
			commit: mask(commit),
			files,
			patch: !!patch.length,
			commands: later.reduce(
				(n, m) =>
					n + (m.commands?.filter((c) => !c.tool).length ?? 0),
				0,
			),
			compacted: chat.messages.some((m) => !!m.compaction),
			images: turn.user_images.length,
			excluded,
			untracked: untracked.map(mask),
			outside: outside.map(mask),
			check: !!argv,
		};
	} catch (error) {
		signal?.throwIfAborted();

		const message =
			error instanceof Error
				? error.message
				: 'Could not save the case.';

		throw new Error(case_label(message, chat.redact));
	}
}
