import { expect, test, vi } from 'vite-plus/test';
import { drawn } from './director.ts';

test('a missing target fails with its selector and stops polling', async () => {
	vi.useFakeTimers();
	vi.stubGlobal('document', { querySelector: () => null });

	try {
		const failed = expect(drawn('.missing')).rejects.toThrow(
			'.missing',
		);

		await vi.advanceTimersByTimeAsync(3000);
		await failed;
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	}
});
