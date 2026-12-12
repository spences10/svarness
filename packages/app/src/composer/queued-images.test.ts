import { Conversation, type SteerMessage } from '@svarness/core';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { finalize, restore_attachments } from './attachments.ts';

test.each(['steer', 'message'] as const)(
	'a joined %s keeps each image with its chip through rewind and resend',
	async (kind) => {
		const images = ['a', 'b', 'c', 'd'].map((name) => ({
			name: `${name}.png`,
			mime: 'image/png',
			data: Buffer.from(name).toString('base64'),
			bytes: 1,
		}));

		let steered: readonly SteerMessage[] = [];
		let last: SteerMessage | undefined;

		const chat = new Conversation({
			queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
			model: {
				async reply({ messages, steer }) {
					last = messages.at(-1);

					if (messages.length !== 1) return;

					chat.enqueue(
						'before [Image #1] [Image #2]',
						images.slice(0, 2),
						kind,
					);
					chat.enqueue('compare with [Image #1]', [], kind);
					chat.enqueue(
						'after [Image #1] [Image #2], again [Image #1]',
						images.slice(2),
						kind,
					);
					steered = steer!();
				},
			},
		});

		try {
			await chat.send('start');
			await until(
				() => chat.phase === 'idle' && chat.turns.length === 2,
			);

			const expected = {
				role: 'user',
				text: 'before [Image #1] [Image #2]\n\ncompare with [Image #1]\n\nafter [Image #3] [Image #4], again [Image #3]',
				images,
			};

			expect(kind === 'steer' ? steered : [last]).toEqual([expected]);

			const turn = await chat.rewind(1, { files: false });

			const resend = finalize(
				turn.draft,
				restore_attachments(turn.images),
			);

			last = undefined;
			await chat.send(resend.text, resend.images);
			expect(last).toEqual(expected);
		} finally {
			chat.dispose();
		}
	},
);
