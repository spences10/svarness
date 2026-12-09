import { observability_hash } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { parse_hash } from './report.ts';

// The page reads what the shared builder (also used by the terminal's
// /observability) writes.
test('parse_hash reads back what observability_hash builds', () => {
	for (const where of [
		{ view: 'overview', range: '7d', search: '', workspace: '' },
		{ view: 'tools', range: '30d', search: '', workspace: '' },
		{
			view: 'sessions',
			range: 'all',
			search: 'a b',
			workspace: '/r',
		},
		{ view: 'sessions', range: '24h', search: '', workspace: '' },
	] as const)
		expect(parse_hash(observability_hash(where))).toEqual(where);
});
