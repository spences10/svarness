import type { Conversation } from '@svarness/core';
import type { Turn } from '@svarness/domain';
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

export const eval_guide = [
	'/eval save [name] · Save the latest turn that changed files as a case.',
	'/eval turns · List file-changing turns in this session.',
	'/eval recommend [case] · Compare models and check session history.',
	'/eval help · Choose a turn and add a check.',
].join('\n');

const save_help = [
	'/eval save [name] [--turn N] [-- command args…]',
	'/eval save fix --turn 2 -- node --test "login test.js"',
	'Use /eval turns for numbers. Without a name, the session title or prompt supplies one.',
	'After --, whitespace separates arguments outside single or double quotes. Adjacent parts join. No shell or escapes; quote literal backslashes.',
	'Saves the prompt and optional check in .svarness/evals/<name>/case.json without running the check. Keep secrets out.',
].join('\n');

// A case folder name from free text.
export const case_name_of = (text: string, redact?: Redact) =>
	case_label(text, redact)
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/, '') || 'case';

// An empty quoted word is an argument too. Do not interpret shell
// syntax or print the input, even in errors.
function check_argv(text: string) {
	const argv: string[] = [];
	let quote = '';
	let word: string | undefined;

	for (const char of text) {
		if (char === '\0')
			throw new Error('Check arguments cannot contain NUL.');

		if (quote) {
			if (char === quote) quote = '';
			else word += char;
		} else if (char === '"' || char === "'") {
			quote = char;
			word ??= '';
		} else if (/\s/.test(char)) {
			if (word !== undefined) argv.push(word);
			word = undefined;
		} else if (char === '\\') {
			throw new Error(
				'Quote literal backslashes. /eval save does not use escapes.',
			);
		} else word = (word ?? '') + char;
	}

	if (quote) throw new Error('Unclosed quote in the check after --.');

	if (word !== undefined) argv.push(word);

	if (!argv[0]?.trim())
		throw new Error('Supply a check command after --.');

	return argv;
}

function save_options(args: string) {
	const split = args.search(/\s--(?=\s|$)/);
	const head = split < 0 ? args : args.slice(0, split);
	const [sub, ...words] = head.trim().split(/\s+/);

	if (sub !== 'save') return;

	const name = words[0]?.startsWith('-') ? undefined : words.shift();

	if (words.length && words[0] !== '--turn') return;

	const number = Number(words[1]);

	if (
		words.length &&
		(words.length !== 2 ||
			!/^[1-9]\d*$/.test(words[1]) ||
			!Number.isSafeInteger(number))
	)
		throw new Error('Use --turn N with a number from /eval turns.');

	return {
		name,
		turn: words.length ? number : undefined,
		argv: split < 0 ? undefined : check_argv(args.slice(split + 3)),
	};
}

const no_changes =
	'No turn has changed files yet. Only recorded edits still applied count, not shell writes.';

// Mask before clipping a preview or deriving a folder name. A redactor
// failure must not reveal the original text or the error's contents.
function case_label(text: string, redact?: Redact) {
	try {
		return redact ? redact(text) : redact_text(text).text;
	} catch {
		return '[hidden]';
	}
}

function eval_turns(history: readonly Turn[], redact?: Redact) {
	const turns = history.filter((turn) => turn.changes_applied);

	if (!turns.length) return no_changes;

	try {
		const mask = redact?.snapshot?.() ?? redact;

		return [
			'File changes by user turn · /eval save [name] --turn N',
			...turns.map((turn) => {
				const prompt = case_label(turn.user_text, mask);

				return `${turn.index + 1} · ${clip_line(prompt, 80)}`;
			}),
		].join('\n');
	} catch {
		throw new Error('Could not mask the prompt previews.');
	}
}

function selected_turn(turns: readonly Turn[], number?: number) {
	const turn =
		number === undefined
			? turns.findLast((t) => t.changes_applied)
			: turns[number - 1];

	if (turn?.changes_applied) return turn;

	if (number === undefined) throw new Error(no_changes);

	throw new Error(
		`Turn ${number} has no recorded edits still applied. Choose a turn from /eval turns.`,
	);
}

const untracked_shown = 8;
const result = (text: string) => ({ kind: 'message' as const, text });

// A tool sees the user message that started its own reply, too.
const completed_turns = (chat: Conversation) =>
	chat.phase === 'replying' ? chat.turns.slice(0, -1) : chat.turns;

export function replay_turns(chat: Conversation): string {
	return eval_turns(completed_turns(chat), chat.redact);
}

export async function capture_turn(
	chat: Conversation,
	workspace: string,
	options: { name: string; turn?: number; argv?: string[] },
): Promise<string> {
	const { name, turn, argv } = options;

	if (!v.is(v.string(), name) || !case_name_pattern.test(name))
		throw new Error('Supply a valid case name.');

	if (turn !== undefined && (!Number.isSafeInteger(turn) || turn < 1))
		throw new Error('Choose a turn number from /eval turns.');

	if (
		argv !== undefined &&
		(!v.is(argv_schema, argv) ||
			!argv[0].trim() ||
			argv.some((arg) => arg.includes('\0')))
	)
		throw new Error('Supply a check command with no NULs in argv.');

	if (chat.phase === 'replying' && chat.turns.at(-1)?.changes_applied)
		throw new Error(
			'This turn already changed files. Save the case in a new turn.',
		);

	const selected = selected_turn(completed_turns(chat), turn);

	try {
		const saved = await save_case(chat, selected, options, {
			workspace,
		});

		return case_label(saved.text, chat.redact);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: 'Could not save the case.';

		throw new Error(case_label(message, chat.redact));
	}
}

export async function eval_command(
	args: string,
	chat: Conversation,
	services?: Pick<AppServices, 'workspace' | 'session_title'>,
) {
	const command = args.trim();

	if (command === 'turns')
		return result(eval_turns(chat.turns, chat.redact));

	if (command === 'help') return result(save_help);

	const options = save_options(command);

	if (!options) return result(eval_guide);

	if (!services) throw new Error('Eval cases are unavailable.');

	if (chat.phase !== 'idle')
		throw new Error('Finish the current turn before saving a case.');

	const turn = selected_turn(chat.turns, options.turn);

	return save_case(chat, turn, options, services);
}

/** Save one prompt, not its conversation. Reconstruct the start from
 * this and all later recorded writes, including those since reverted. */
async function save_case(
	chat: Conversation,
	turn: Turn,
	options: { name?: string; argv?: string[] },
	services: {
		workspace: string;
		session_title?: AppServices['session_title'];
	},
) {
	const later = chat.messages.slice(turn.at_message);

	const changes = later
		.flatMap((m) => m.changes ?? [])
		.filter((c) => c.status === 'applied' || c.status === 'reverted');

	const { commit, patch, files, outside, untracked, excluded } =
		await start_patch(services.workspace, changes);

	const name =
		options.name ??
		case_name_of(
			services.session_title?.()?.title ?? turn.user_text,
			chat.redact,
		);

	const body: CaseFile = {
		prompt: turn.user_text,
		base: { commit, ...(patch.length && { patch: 'start.patch' }) },
		checks: options.argv
			? [{ name: 'test', argv: options.argv }]
			: [],
	};

	const { dir } = await write_case(
		cases_folder(services.workspace),
		name,
		body,
		patch,
	);

	const commands = later.reduce(
		(n, m) => n + (m.commands?.filter((c) => !c.tool).length ?? 0),
		0,
	);

	return result(
		[
			`Saved eval case ${name} · ${relative(services.workspace, dir)}/ · turn ${turn.index + 1}, base ${commit.slice(0, 8)}, ` +
				(patch.length
					? `start.patch with ${files} file${files === 1 ? '' : 's'}`
					: 'no start.patch (reconstruction matches HEAD)'),
			'Approximate start: the case reverses recorded edits against the current HEAD and working tree. Later commits, missing history and unrecorded writes may affect replay.',
			commands &&
				`${commands} shell command${commands === 1 ? '' : 's'} recorded from this turn on. Their file changes may remain.`,
			chat.messages.some((m) => m.compaction) &&
				'Only the selected prompt is saved, not earlier messages or compaction summaries.',
			turn.user_images.length &&
				'The prompt is the message text; its attached images are not saved.',
			excluded &&
				`Recorded paths left out (ignored or in the case folder): ${excluded}.`,
			untracked.length &&
				`Untracked files copied into start.patch: ${untracked.slice(0, untracked_shown).join(', ')}${untracked.length > untracked_shown ? `, +${untracked.length - untracked_shown} more` : ''}.`,
			outside.length &&
				`Left out, outside the repository: ${outside.join(', ')}.`,
			'Review the saved files for secrets before sharing or running.',
			options.argv
				? `Check saved, not run. Verify it: svarness eval verify --case ${name}`
				: 'Add a check to "checks": [] in case.json before running the case, e.g. { "name": "test", "argv": ["pnpm", "test"] }.',
			`Run it: svarness eval run --case ${name} --model <provider/model>`,
		]
			.filter(Boolean)
			.join('\n'),
	);
}
