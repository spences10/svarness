import type { ChatModel } from '@svarness/domain';
import { describe_images } from './images.ts';
import { create_turns, type Tools } from './step.ts';
import {
	numbered_step,
	tour,
	tour_list,
	welcome,
	worded_step,
} from './tour.ts';
import { create_demo_workspace } from './workspace.ts';

export { make_changelog } from './changelog.ts';

export { tour, welcome };

export { tour_view } from './view.ts';

function scripted_model(
	respond: ChatModel['reply'],
	next: () => string | undefined,
): ChatModel {
	return {
		async reply(input) {
			const started_at = Date.now();
			let output = 0;
			await respond({
				...input,
				on_event(event) {
					if (event.type === 'text') output += event.delta.length;
					input.on_event(event);
				},
			});

			const prompt = input.messages.reduce(
				(n, m) => n + m.text.length,
				0,
			);

			input.on_event({
				type: 'request',
				provider: 'demo',
				model: 'scripted',
				started_at,
				ended_at: Date.now(),
				stop_reason: 'stop',
				input_tokens: Math.ceil(prompt / 4) + 40,
				output_tokens: Math.ceil(output / 4) + 5,
				cache_read_tokens: Math.ceil(prompt / 8),
				cache_write_tokens: 0,
				cost_usd: 0,
				context_window: 128_000,
			});
		},
		suggest: async () => next(),
	};
}

function tour_model(tools: Tools, has_git: boolean) {
	const start_turn = create_turns(tools, has_git);
	let last = 0;

	const respond: ChatModel['reply'] = async (input) => {
		const { messages, signal, on_change } = input;
		signal.throwIfAborted();
		const { say, run, run_tool, play } = start_turn(input);

		function step(n: number) {
			last = n;

			return play(n);
		}

		const users = messages.filter((m) => m.role === 'user');
		const prompt = (users.at(-1)?.text ?? '').trim();
		const attached = users.at(-1)?.images;

		if (attached?.length) return say(describe_images(attached));
		const number = numbered_step(prompt);

		if (number) return step(number);

		if (/^(next|continue|go on|n)\s*[.!]?$/i.test(prompt)) {
			if (last >= tour.length)
				return say(
					`You finished the tour.\n\n${tour_list}\n\nPick one to repeat.`,
				);

			return step(last + 1);
		}

		const previous = users.at(-2);

		if (
			previous &&
			/\b(previous|last|before|just (ask|say|said))\b/i.test(prompt)
		)
			return say(`Your previous message was: ${previous.text}`);

		if (/^(help|tour|steps|menu)\b/i.test(prompt))
			return say(
				`The tour:\n\n${tour_list}\n\nType a number or \`next\`.`,
			);

		if (
			on_change &&
			/^(?:make|create|add) (?:a |an |the )?(?:new )?file\b/i.test(
				prompt,
			)
		) {
			const path =
				prompt.match(/\b(?:called|named) ([\w./-]+)/i)?.[1] ??
				'NOTES.md';

			const result = await run_tool('write_file', () =>
				on_change({ path, contents: '# Notes\n' }),
			);

			return say(result.text);
		}

		if (/\breadme\b/i.test(prompt)) {
			const text = await run('read', () =>
				tools.read('README.md', signal),
			);

			return say(text);
		}

		const found = worded_step(prompt);

		if (found) return step(found);

		return say(
			`I only know the tour.\n\n${tour_list}\n\nType a number or \`next\`.`,
		);
	};

	return scripted_model(respond, () => tour[last]?.phrase);
}

export async function create_demo() {
	const { cwd, tools, has_git, cleanup } =
		await create_demo_workspace();

	const model = tour_model(tools, has_git);

	return { cwd, model, tools, welcome, cleanup };
}
