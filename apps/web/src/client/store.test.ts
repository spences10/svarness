import { expect, test, vi } from 'vite-plus/test';
import { Session } from './store.svelte.ts';

test('actions, command outcomes and queued drafts report connection failures without accepting the request', async () => {
	const session = new Session();
	const post = vi.fn().mockRejectedValue(new TypeError('offline'));
	vi.stubGlobal('fetch', post);

	try {
		for (const [request, refused] of [
			[() => session.act({ action: 'send', text: 'draft' }), false],
			[() => session.command('/undo'), false],
			[() => session.unqueue(1), undefined],
		] as const) {
			session.notice = '';
			expect(await request()).toBe(refused);
			expect(session.notice).toBe('Could not reach the terminal.');
		}

		post.mockResolvedValueOnce(
			new Response(' Busy.\n', { status: 409 }),
		);
		expect(await session.act({ action: 'undo' })).toBe(false);
		expect(session.notice).toBe('Busy.');

		post.mockResolvedValueOnce(new Response(null, { status: 204 }));
		expect(await session.act({ action: 'stop' })).toBe(true);
		const draft = { text: 'edit', before: 4, images: [] };
		post.mockResolvedValueOnce(Response.json(draft));
		expect(await session.unqueue(1)).toEqual(draft);
	} finally {
		session.close();
		vi.unstubAllGlobals();
	}
});
