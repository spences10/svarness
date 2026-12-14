import { get } from 'node:http';
import { expect, test } from 'vite-plus/test';
import { open_dashboard } from './test.ts';

test('a fragment credential opens only its own dashboard', async () => {
	const s = await open_dashboard();
	const other = await open_dashboard();
	const page = await fetch(s.origin);

	expect(page.status).toBe(200);
	expect(page.headers.has('set-cookie')).toBe(false);
	expect(await page.text()).not.toContain(s.token);
	expect(s.bootstrap.status).toBe(200);
	const cookie = s.bootstrap.headers.get('set-cookie');
	expect(cookie).toContain('HttpOnly');
	expect(cookie).toContain('SameSite=Strict');
	expect(s.bootstrap.headers.has('access-control-allow-origin')).toBe(
		false,
	);
	expect((await s.get('/api/bootstrap', other.cookie)).status).toBe(
		401,
	);
	expect(
		(await s.get('/api/bootstrap', `${other.cookie}; ${s.cookie}`))
			.status,
	).toBe(200);
	expect(
		(await fetch(`${s.origin}/api/bootstrap?token=${s.token}`))
			.status,
	).toBe(401);
});

test('data and the event stream require authentication', async () => {
	const s = await open_dashboard();

	for (const path of [
		'/api/bootstrap',
		'/api/trace',
		'/api/trace/span?id=7',
		'/api/context',
		'/api/session',
		'/api/event?id=1',
		'/events',
	]) {
		expect((await fetch(s.origin + path)).status, path).toBe(401);
	}

	expect(
		(await fetch(s.origin + '/api/events/search', { method: 'POST' }))
			.status,
	).toBe(401);
});

test('loopback Host and matching Origin are required even with a valid cookie', async () => {
	const { origin, port, cookie } = await open_dashboard();

	// fetch sets Host itself. Exercise the listener with the raw header.
	const status = (host: string) =>
		new Promise<number | undefined>((resolve, reject) => {
			get(
				origin + '/api/bootstrap',
				{ headers: { host, cookie } },
				(res) => {
					res.resume();
					resolve(res.statusCode);
				},
			).on('error', reject);
		});

	expect(await status(`unrelated.example:${port}`)).toBe(403);
	expect(await status('127.0.0.1:1')).toBe(403);
	expect(await status(`localhost:${port}`)).toBe(200);

	const blocked = await fetch(origin + '/api/events/search', {
		method: 'POST',
		headers: { cookie, origin: 'https://unrelated.example' },
	});

	expect(blocked.status).toBe(403);
});
