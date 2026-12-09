import { expect, test } from 'vite-plus/test';
import { observability_hash, trace_hash } from './hash.ts';

test('observability hashes leave defaults out and carry the sessions filters', () => {
	expect(observability_hash({ view: 'overview', range: '7d' })).toBe(
		'#/observability/overview',
	);
	expect(observability_hash({ view: 'tools', range: '30d' })).toBe(
		'#/observability/tools?range=30d',
	);
	expect(
		observability_hash({
			view: 'sessions',
			range: 'all',
			search: 'a b',
			workspace: '/repo',
		}),
	).toBe(
		'#/observability/sessions?range=all&q=a+b&workspace=%2Frepo',
	);
	// Filters belong to the sessions view only.
	expect(
		observability_hash({ view: 'tools', range: '7d', search: 'x' }),
	).toBe('#/observability/tools');
});

test('trace hashes name the session and the span', () => {
	expect(trace_hash({})).toBe('#/session');
	expect(trace_hash({ session: 'a/b' })).toBe('#/session/a%2Fb');
	expect(trace_hash({ session: 'abc', span: 3 })).toBe(
		'#/session/abc?span=3',
	);
	expect(trace_hash({ span: 0 })).toBe('#/session?span=0');
});
