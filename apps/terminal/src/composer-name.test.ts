import { Conversation } from '@svarness/core';
import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import type { AppServices } from './services';
import { Settings } from './settings.svelte';
import { name_label } from './status';
import { frame_with, retry_frame_waits } from './test-frames';

test('the label is padded, cut to the room the status leaves, and hidden without room', () => {
	expect(name_label('', 'Ready', 80)).toBe('');
	expect(name_label('modular-app-features', 'Ready', 80)).toBe(
		'\u00a0modular-app-features\u00a0',
	);

	// The status title takes the left of the rule: 'Replying… Esc to stop'.
	const cut = name_label(
		'modular-app-features',
		'Replying… Esc to stop',
		40,
	);

	expect(cut.startsWith('\u00a0modular')).toBe(true);
	expect(cut.endsWith('…\u00a0')).toBe(true);
	expect(Bun.stringWidth(cut)).toBeLessThanOrEqual(40 - 4 - 23 - 1);
	expect(name_label('modular-app-features', 'Ready', 8)).toBe('');
	expect(
		name_label('modular-app-features', 'Replying… Esc to stop', 30),
	).toBe('');
});

function services(name: string): AppServices {
	// SAFETY: a render with no model reads only the name from the services.
	return { session_name: () => name } as AppServices;
}

async function composer_top(width: number, name: string) {
	const chat = new Conversation({
		model: { async reply() {} },
	});

	const ui = await testRender(App, {
		width,
		height: 24,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			services: services(name),
			settings: new Settings(),
		},
	});

	retry_frame_waits(ui);

	try {
		const frame = await frame_with(ui, '╭');

		return (
			frame
				.split('\n')
				.filter((line) => line.includes('╭'))
				.at(-1)
				?.trim() ?? ''
		);
	} finally {
		ui.renderer.destroy();
		chat.dispose();
	}
}

test('the session name sits at the right of the composer border, wide and narrow', async () => {
	const wide = await composer_top(84, 'modular-app-features');
	expect(wide).toMatch(/\u00a0modular-app-features\u00a0─*╮$/);

	const narrow = await composer_top(24, 'modular-app-features');
	expect(narrow).toContain('…');
	expect(narrow.endsWith('╮')).toBe(true);
	expect(Bun.stringWidth(narrow)).toBeLessThanOrEqual(24);

	const tiny = await composer_top(10, 'modular-app-features');
	expect(tiny).not.toContain('modular');
});

test('a session without a title shows nothing on the border', async () => {
	const top = await composer_top(84, '');
	expect(top).toMatch(/^╭─+╮$/);
});
