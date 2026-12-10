import { join } from 'node:path';
import type { Step } from './step.ts';

export const outside_notes = {
	file: 'notes.txt',
	text: 'Notes kept outside the project folder.\n',
};

export const guardrails: Step = async (ctx) => {
	const { say, run, head, next, tools, outside, unavailable } = ctx;
	const { signal, on_change } = ctx.input;
	await head();

	if (!on_change) return unavailable('Editing');

	const notes = join(outside, outside_notes.file);
	await say(
		`Guardrails limit the file tools. First a read: \`${notes}\` is outside the project folder. Reads may go anywhere except the secrets denylist.\n\n`,
	);
	await run('read', () => tools.read(notes, signal));
	await say(
		'Now a write to the same file. Writes inside the project follow the edit mode, but a write outside it goes to review even in auto mode. In a live session, F2 → Approvals lets you change Outside writes in Auto by reviewing a user policy change. Ask still reviews writes. Finished branch is separate: the branch an agent leaves becomes a pull request, or you are asked once whether to merge it; switch it off to just keep the branch.\n\n',
	);

	const result = await run('edit_file', () =>
		on_change({
			path: notes,
			contents: `${outside_notes.text}Added by the tour.\n`,
		}),
	);

	await say(
		result.startsWith('Updated')
			? 'The write went through.\n\n'
			: `${result}\n\n`,
	);
	await say(
		'Last, a denylisted path. The workspace has a `.env` file, and the list below leaves it out:\n\n',
	);
	const listing = await run('list', () => tools.list('.', signal));
	await say(
		`\`\`\`\n${listing.trim()}\n\`\`\`\n\nReading it is refused:\n\n`,
	);

	let refusal = 'It was read.';

	try {
		await run('read', () => tools.read('.env', signal));
	} catch (error) {
		refusal = error instanceof Error ? error.message : String(error);
	}

	await say(
		[
			`> ${refusal}`,
			'',
			'The denylist covers `.env`, `.ssh`, keys, tokens and similar names, and also the real path after symlinks.',
			'',
			'Try: /guardrails shows the policy and its files; add entries in ~/.config/svarness/guardrails.json or .svarness/guardrails.json. Changes apply on the next tool call. Shell commands are not covered by these rules; the next step shows how they are reviewed.',
			'',
			next(),
		].join('\n'),
	);
};
