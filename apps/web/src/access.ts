// Who may use the browser twin: a request to this port by a loopback name,
// with the random token from the link (GET only), the cookie the first
// page load sets, or the x-svarness-token header.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { cookie_value } from './routes/index.ts';

const cookie_name = 'svarness_web';

export type Admitted = {
	url: URL;
	// The Host header, lowercased: 127.0.0.1:<port> or localhost:<port>.
	host: string;
	// The token came in the link, so the page sets the cookie.
	from_query: boolean;
};

export function create_access() {
	const token = randomBytes(32).toString('hex');

	const same = (given: string | null | undefined) =>
		!!given &&
		given.length === token.length &&
		timingSafeEqual(Buffer.from(given), Buffer.from(token));

	return {
		token,
		cookie: `${cookie_name}=${token}; HttpOnly; SameSite=Strict; Path=/`,
		// How `req` got in, or the status and reason it is refused.
		check(
			req: Request,
			port: number | undefined,
		): Admitted | { status: 401 | 403; refused: string } {
			// DNS rebinding: a page on another name resolving to 127.0.0.1
			// still sends its own Host.
			const host = req.headers.get('host')?.toLowerCase();

			if (
				host !== `127.0.0.1:${port}` &&
				host !== `localhost:${port}`
			)
				return { status: 403, refused: 'Forbidden host.' };
			const url = new URL(req.url);

			const from_query =
				req.method === 'GET' && same(url.searchParams.get('token'));

			if (
				!from_query &&
				!same(cookie_value(req.headers.get('cookie'), cookie_name)) &&
				!same(req.headers.get('x-svarness-token'))
			)
				return { status: 401, refused: 'Unauthorized.' };

			return { url, host, from_query };
		},
	};
}
