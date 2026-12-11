import type { Conversation } from '@svarness/core';
import {
	cases_folder,
	start_patch,
	write_case,
	type CaseFile,
} from '@svarness/eval-case';
import { relative } from 'node:path';
import type { AppServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';

const usage = [
	'/eval save [name] saves the latest turn that changed files as an eval case in .svarness/evals/<name>/.',
	'Without a name, one is made from the session name or the prompt.',
].join('\n');

// A case folder name from free text.
export const case_name_of = (text: string) =>
	text
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/, '') || 'case';

// A change that was written to the file, whether or not it was reverted
// since.
const was_written = (status: string) =>
	status === 'applied' || status === 'reverted';

const untracked_shown = 8;

const no_check_note = `No check is set, so case.json has "checks": [] and svarness eval run rejects it until you add one: { "name": "...", "argv": [...] } (or set /check and save again as another name). --case runs the others meanwhile.`;

/**
 * /eval save: the latest turn that changed files becomes a case: its
 * prompt, the repository's HEAD, a patch of what differed from HEAD
 * when the turn began, and the /check command as the check. It writes
 * files under .svarness/evals/ and runs nothing.
 */
export async function eval_command(
	args: string,
	chat: Conversation,
	settings: Pick<Settings, 'check' | 'check_argv'>,
	services?: Pick<AppServices, 'workspace' | 'session_title'>,
) {
	const [sub, ...rest] = args.trim().split(/\s+/);

	if (sub !== 'save' || rest.length > 1)
		return { kind: 'message' as const, text: usage };

	if (!services) throw new Error('Eval cases are unavailable.');

	if (chat.phase !== 'idle')
		throw new Error('Finish the current turn before saving a case.');

	const turn = chat.turns.findLast((t) => t.changes_applied);

	if (!turn) throw new Error('No turn has changed files yet.');

	const later = chat.messages.slice(turn.at_message);

	const changes = later
		.flatMap((m) => m.changes ?? [])
		.filter((c) => was_written(c.status));

	const { commit, patch, files, outside, untracked } =
		await start_patch(services.workspace, changes);

	const name =
		rest[0] ??
		case_name_of(services.session_title()?.title ?? turn.user_text);

	const body: CaseFile = {
		prompt: turn.user_text,
		base: { commit, ...(patch.length && { patch: 'start.patch' }) },
		checks: settings.check_argv
			? [{ name: settings.check, argv: [...settings.check_argv] }]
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

	return {
		kind: 'message' as const,
		text: [
			`Saved eval case ${name} · ${relative(services.workspace, dir)}/ · turn ${turn.index + 1}, base ${commit.slice(0, 8)}, ` +
				(patch.length
					? `start.patch with ${files} file${files === 1 ? '' : 's'}`
					: 'no start.patch (the tree matched HEAD)'),
			!body.checks.length && no_check_note,
			turn.user_images.length &&
				'The prompt is the message text; its attached images are not saved.',
			commands &&
				`${commands} shell command${commands === 1 ? '' : 's'} ran in this turn and after: files they changed are not recorded, so start.patch still holds them.`,
			untracked.length &&
				`Untracked files copied into start.patch: ${untracked.slice(0, untracked_shown).join(', ')}${untracked.length > untracked_shown ? `, +${untracked.length - untracked_shown} more` : ''}. Read it before committing the case.`,
			outside.length &&
				`Left out, outside the repository: ${outside.join(', ')}.`,
			`Run it: svarness eval run --case ${name} --model <provider/model>`,
		]
			.filter(Boolean)
			.join('\n'),
	};
}
