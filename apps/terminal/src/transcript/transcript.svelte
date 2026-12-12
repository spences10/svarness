<script lang="ts">
	import type { Settings } from '@svarness/app/settings/settings.svelte';
	import type { ChatMessage, Conversation } from '@svarness/core';
	import { set_primitives } from '@svarness/ui';
	import Messages from '@svarness/ui/messages.svelte';
	import Splash from '@svarness/ui/splash.svelte';
	import { splash_facts, type Theme } from '@svarness/view';
	import { terminal_primitives } from '../primitives/index.ts';
	import { version } from '../version.ts';

	let {
		chat,
		theme,
		welcome,
		thinking_open,
		width,
		settings,
	}: {
		chat: {
			messages: readonly ChatMessage[];
			phase: Conversation['phase'];
			pin?: Conversation['pin'];
		};
		theme: Theme;
		// Shown as a reply while the conversation is empty.
		welcome?: string;
		thinking_open: boolean;
		width: number;
		// Transcript preferences and the workspace name for the splash.
		settings: Pick<
			Settings,
			'activity_display' | 'diff_lines' | 'splash' | 'project'
		>;
	} = $props();

	set_primitives(terminal_primitives());

	const max_lines = $derived(Number(settings.diff_lines) || Infinity);

	const facts = $derived(
		splash_facts({
			version,
			node: process.versions.node,
			workspace: settings.project,
		}),
	);
</script>

<Messages
	messages={chat.messages}
	replying={chat.phase === 'replying'}
	{theme}
	{width}
	{max_lines}
	{welcome}
	compact={settings.activity_display === 'compact'}
	open={thinking_open}
	onpin={(id) => chat.pin?.(id)}
>
	{#snippet empty()}
		{#if settings.splash !== 'off'}
			<Splash
				{theme}
				{width}
				{facts}
				animate={settings.splash === 'on'}
			/>
		{/if}
	{/snippet}
</Messages>
