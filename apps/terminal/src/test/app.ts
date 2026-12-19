import type { Conversation } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import type { ComponentProps } from 'svelte';
import { onTestFinished } from 'vite-plus/test';
import App from '../app.svelte';
import { retry_frame_waits } from './frames.ts';

type AppProps = Omit<ComponentProps<typeof App>, 'conversation'>;

export async function render_app(
	conversation: Conversation,
	{
		width = 84,
		height = 24,
		kitty = true,
		exit_on_ctrl_c,
		mode = 'Offline fixture',
		...props
	}: Partial<AppProps> & {
		width?: number;
		height?: number;
		kitty?: boolean;
		exit_on_ctrl_c?: boolean;
	} = {},
) {
	const ui = await testRender(App, {
		width,
		height,
		kittyKeyboard: kitty,
		exitOnCtrlC: exit_on_ctrl_c,
		props: { conversation, mode, ...props },
	});

	retry_frame_waits(ui);
	onTestFinished(async () => {
		if (!ui.renderer.isDestroyed) await ui.dispose();
		conversation.dispose();
	});

	return ui;
}
