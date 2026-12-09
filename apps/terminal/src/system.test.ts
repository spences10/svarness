import { expect, test } from 'vite-plus/test';
import { open_url } from './system.ts';

test('open_url refuses anything that is not http(s)', async () => {
	expect(await open_url('file:///etc/passwd')).toBe(false);
	expect(await open_url('javascript:alert(1)')).toBe(false);
});
