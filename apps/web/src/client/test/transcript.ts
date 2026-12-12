import { render } from 'svelte/server';
import type { WireMessage } from '../../wire/index.ts';
import Transcript from '../transcript.svelte';

// Keep newlines intact for command logs and diagnostics.
export function transcript(
	message: Partial<WireMessage> & { text: string },
	compact = true,
) {
	return render(Transcript, {
		props: {
			messages: [{ key: 1, role: 'assistant', ...message }],
			busy: false,
			compact,
		},
	}).body;
}
