import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create_read_session } from '../src/pi';

test('Pi only registers and activates the read tool', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svelte-pi-'));
	try {
		const session = await create_read_session(dir, dir);
		try {
			expect(session.getActiveToolNames()).toEqual(['read']);
			expect(session.getAllTools().map(tool => tool.name)).toEqual(['read']);
		} finally {
			session.dispose();
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
