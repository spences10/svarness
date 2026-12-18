import type {
	ExtensionCaptureIndices,
	ExtensionCaptureResult,
	ExtensionContext,
	ExtensionSlashCommand,
} from 'svarness';

export const save_action = 'save';

export function eval_capture(
	pattern: string,
): NonNullable<ExtensionSlashCommand['capture']> {
	const name = new RegExp(pattern);
	return {
		action: save_action,
		parse(tokens) {
			const indices: ExtensionCaptureIndices = {};
			const split = tokens.findIndex(({ raw }) => raw === '--');
			const end = split < 0 ? tokens.length : split;
			const named = end > 0 && !tokens[0].raw.startsWith('-');
			if (named) {
				if (!name.test(tokens[0].raw))
					throw new Error('Supply a valid case name.');
				indices.name_index = 0;
			}

			const flag = named ? 1 : 0;
			if (flag < end) {
				if (tokens[flag].raw !== '--turn') return;
				const turn = tokens[flag + 1]?.raw;
				if (
					end !== flag + 2 ||
					!/^[1-9]\d*$/.test(turn) ||
					!Number.isSafeInteger(Number(turn))
				)
					throw new Error(
						'Use --turn N with a number from /eval turns.',
					);
				indices.turn_index = flag + 1;
			}

			if (split >= 0) {
				const argv = tokens.slice(split + 1);
				if (!argv[0]?.value.trim())
					throw new Error('Supply a check command after --.');
				if (argv.some(({ value }) => value.includes('\0')))
					throw new Error('Check arguments cannot contain NUL.');
				indices.argv_index = split + 1;
			}
			return indices;
		},
	};
}

type Replay = NonNullable<ExtensionContext['replay']>;

export function turn_list(
	turns: ReturnType<Replay['turns']> | string,
) {
	if (typeof turns === 'string') return turns;
	if (!turns.length)
		return 'No turn has changed files yet. Only recorded edits still applied count, not shell writes.';
	return [
		'File changes by user turn · /eval save [name] --turn N',
		...turns.map(({ turn, preview }) => `${turn} · ${preview}`),
	].join('\n');
}

const untracked_shown = 8;

export function save_result(saved: ExtensionCaptureResult | string) {
	if (typeof saved === 'string') return saved;
	const {
		name,
		dir,
		turn,
		commit,
		files,
		commands,
		untracked,
		outside,
	} = saved;
	return [
		`Saved eval case ${name} · ${dir}/ · turn ${turn}, base ${commit.slice(0, 8)}, ` +
			(saved.patch
				? `start.patch with ${files} file${files === 1 ? '' : 's'}`
				: 'no start.patch (reconstruction matches HEAD)'),
		'Approximate start: the case reverses recorded edits against the current HEAD and working tree. Later commits, missing history and unrecorded writes may affect replay.',
		commands &&
			`${commands} shell command${commands === 1 ? '' : 's'} recorded from this turn on. Their file changes may remain.`,
		saved.compacted &&
			'Only the selected prompt is saved, not earlier messages or compaction summaries.',
		saved.images &&
			'The prompt is the message text; its attached images are not saved.',
		saved.excluded &&
			`Recorded paths left out (ignored or in the case folder): ${saved.excluded}.`,
		untracked.length &&
			`Untracked files copied into start.patch: ${untracked.slice(0, untracked_shown).join(', ')}${untracked.length > untracked_shown ? `, +${untracked.length - untracked_shown} more` : ''}.`,
		outside.length &&
			`Left out, outside the repository: ${outside.join(', ')}.`,
		'Review the saved files for secrets before sharing or running.',
		saved.check
			? `Check saved, not run. Verify it: svarness eval verify --case ${name}`
			: 'Add a check to "checks": [] in case.json before running the case, e.g. { "name": "test", "argv": ["pnpm", "test"] }.',
		`Run it: svarness eval run --case ${name} --model <provider/model>`,
	]
		.filter(Boolean)
		.join('\n');
}
