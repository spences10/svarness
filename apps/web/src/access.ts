import {
	randomBytes,
	randomUUID,
	timingSafeEqual,
} from 'node:crypto';

// Cookies are shared across loopback ports. Each dashboard gets its own name.
export function create_access() {
	const name = 'svarness_observe_' + randomUUID();
	const token = randomBytes(32).toString('hex');

	const same = (given: string | null) =>
		!!given &&
		/^[a-f0-9]{64}$/.test(given) &&
		timingSafeEqual(Buffer.from(given), Buffer.from(token));

	return {
		token,
		cookie: `${name}=${token}; HttpOnly; SameSite=Strict; Path=/`,
		admitted(req: Request) {
			if (same(req.headers.get('x-svarness-token'))) return true;
			const cookies = req.headers.get('cookie') ?? '';

			return cookies.split(';').some((part) => {
				const cookie = part.trim();

				return (
					cookie.startsWith(name + '=') &&
					same(cookie.slice(name.length + 1))
				);
			});
		},
	};
}
