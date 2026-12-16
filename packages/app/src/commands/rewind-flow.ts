import type { Conversation } from '@svarness/core';
import type { ImageAttachment } from '@svarness/domain';
import type { RewindChoice } from '@svarness/presentation';
import type { Feedback } from '../feedback.svelte.ts';
import type { AppServices } from '../services.ts';
import { rewind_to } from './session-commands.ts';

export async function rewind_flow(o: {
	chat: Conversation;
	services: AppServices | undefined;
	feedback: Feedback;
	turn_index: number;
	action: RewindChoice;
	alive: () => boolean;
	restore: (draft: string, images: ImageAttachment[]) => void;
}) {
	o.feedback.clear();

	await o.feedback.working(
		o.action === 'branch' ? 'Branching' : 'Rewinding',
		async () => {
			const restored = await rewind_to(
				o.chat,
				o.services,
				o.turn_index,
				o.action,
			);

			o.feedback.notice = restored.notice;

			if (o.alive()) o.restore(restored.draft, restored.images);
		},
	);
}
