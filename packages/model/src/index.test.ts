import { expect, test } from 'vite-plus/test';
import { create_live_model } from './index.ts';

test('an already aborted request needs neither credentials nor network', async () => {
	const reason = new Error('Cancelled by user');

	const outcome = await create_live_model()
		.reply({
			messages: [{ role: 'user', text: 'hi' }],
			signal: AbortSignal.abort(reason),
			on_event() {},
		})
		.catch((error) => error);

	expect(outcome).toBe(reason);
});
