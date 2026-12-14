/** Serve the production build locally for the Playwright scripts. */
import type { Page } from 'playwright';
import { preview } from 'vite';
import type { ReelName, Shape } from './src/frames.ts';

export async function serve_stage() {
	const server = await preview({ preview: { port: 0 } });
	const base = server.resolvedUrls?.local[0];

	return {
		async play(
			page: Page,
			scene: ReelName,
			shape: Shape,
			theme: string,
			still = false,
		) {
			const url = `${base}index.html?scene=${scene}&shape=${shape}&theme=${theme}${still ? '&still' : ''}`;
			const controller = new AbortController();
			const fail = (error: Error) => controller.abort(error);

			page.on('pageerror', fail);

			try {
				const [message] = await Promise.all([
					page.waitForEvent('console', {
						signal: controller.signal,
						timeout: still ? 20_000 : 90_000,
						predicate: (log) =>
							log.type() === 'error' ||
							log.text() === `reel-ended:${scene}`,
					}),
					page.goto(url),
				]);

				if (message.type() === 'error')
					throw new Error(message.text());
			} catch (cause) {
				throw new Error(
					`${scene} (${shape}, ${theme}) did not end.`,
					{
						cause: controller.signal.reason ?? cause,
					},
				);
			} finally {
				page.off('pageerror', fail);
				controller.abort();
			}
		},
		[Symbol.asyncDispose]: () => server.close(),
	};
}
