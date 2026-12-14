import { render } from 'svelte/server';
import { expect, test } from 'vite-plus/test';
import SessionContext from './session-context.svelte';

test('session context shows the recorded estimate and highlights prompt text without executing markup', () => {
	const info = {
		workspace: '/project',
		prompt: '# Request\n<script>alert(1)</script>',
		system_preview: 'Active system preview',
		truncated: true,
		used: 10,
		window: 100,
		percent: 10,
		timestamp: 100,
		estimated: true,
	};

	const { body } = render(SessionContext, { props: { info } });
	expect(body).toContain('estimated after compaction');
	expect(body).toContain('Snapshot');
	expect(body).toContain('Active system preview');
	expect(body).toContain('tok-keyword');
	expect(body).not.toContain('<script>');
	expect(body).toContain('truncated');
	expect(body).toContain('Copy preview');
});

test('there is no copy action without user text', () => {
	const info = { workspace: '/project' };
	const { body } = render(SessionContext, { props: { info } });
	expect(body).toContain('First user prompt unavailable.');
	expect(body).not.toContain('<button');
});
