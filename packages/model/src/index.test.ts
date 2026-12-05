import { expect, test } from 'bun:test';
import { createLiveModel } from './index';

test('an already aborted request needs neither credentials nor network', async () => {
	const reason = new Error('Cancelled by user');
	const outcome = await createLiveModel()
		.reply({
			messages: [{ role: 'user', text: 'hi' }],
			signal: AbortSignal.abort(reason),
			on_event() {},
		})
		.catch((error) => error);
	expect(outcome).toBe(reason);
});
