// The browser twin's side of ask_user: the terminal sends the waiting
// question, the page sends the answer. No Node or DOM imports: both sides
// use this.
import * as v from 'valibot';
import { max_text, type Ask, type Questions } from './questions.ts';

const option_schema = v.object({
	label: v.string(),
	description: v.optional(v.string()),
});

const ask_schema = v.object({
	id: v.number(),
	question: v.string(),
	options: v.array(option_schema),
	multiple: v.boolean(),
	free_text: v.boolean(),
	dismissed: v.optional(v.string()),
});

// Terminal to page, as JSON text frames: the question now waiting, or
// idle when there is none.
const event_schema = v.variant('kind', [
	v.object({ kind: v.literal('ask'), ask: ask_schema }),
	v.object({ kind: v.literal('idle') }),
]);

export type AskSocketEvent = v.InferOutput<typeof event_schema>;

export const ask_event = (ask: Ask | undefined): AskSocketEvent =>
	ask ? { kind: 'ask', ask } : { kind: 'idle' };

// Page to terminal.
const command_schema = v.variant('kind', [
	v.object({
		kind: v.literal('answer'),
		id: v.number(),
		picked: v.array(v.string()),
		text: v.optional(v.pipe(v.string(), v.maxLength(max_text))),
	}),
	v.object({ kind: v.literal('dismiss'), id: v.number() }),
]);

export type AskSocketCommand = v.InferOutput<typeof command_schema>;

const json = <T extends v.GenericSchema>(schema: T) =>
	v.pipe(v.string(), v.parseJson(), schema);

// A frame from the terminal, or undefined when it is not one.
export function parse_ask_event(
	data: string,
): AskSocketEvent | undefined {
	const parsed = v.safeParse(json(event_schema), data);

	return parsed.success ? parsed.output : undefined;
}

// A frame from the page, or undefined when it is not one.
export function parse_ask_command(
	data: string,
): AskSocketCommand | undefined {
	const parsed = v.safeParse(json(command_schema), data);

	return parsed.success ? parsed.output : undefined;
}

// The terminal's side of one page's socket: the waiting question goes out
// whenever it changes, and the page's answers come in.
export function open_ask_socket(
	questions: Questions,
	peer: { send(event: AskSocketEvent): void },
) {
	const show = () => peer.send(ask_event(questions.pending));
	const stop = questions.listen(show);
	show();

	return {
		message(data: string | Uint8Array) {
			const command =
				data instanceof Uint8Array
					? undefined
					: parse_ask_command(data);

			if (!command) return;

			questions.answer(
				command.id,
				command.kind === 'dismiss'
					? { kind: 'dismissed' }
					: {
							kind: 'answered',
							picked: command.picked,
							text: command.text,
						},
			);
		},
		close: stop,
	};
}
