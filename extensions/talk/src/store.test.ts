import { expect, test } from 'vite-plus/test';
import { parse_talk_file } from './store.ts';

test('existing speech settings retain the selected provider and its overrides', () => {
	const saved = {
		enabled: true,
		provider: 'deepgram',
		providers: {
			deepgram: { key: 'test-token', model: 'nova' },
			local: { endpoint: 'http://localhost:9000' },
		},
	};

	expect(parse_talk_file(JSON.stringify(saved))).toEqual(saved);
});
