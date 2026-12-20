<script lang="ts">
	import {
		composer_title,
		type ShellMode,
	} from '@svarness/app/composer';
	import type { AppServices } from '@svarness/app/services';
	import type { Settings } from '@svarness/app/settings/settings.svelte';
	import type { AgentSource } from '@svarness/presentation';
	import type {
		PasteEvent,
		TextareaRenderable,
	} from 'opentui-svelte/core';
	import { use_dimensions } from '../dimensions.ts';
	import ComposerField from '../primitives/composer-field.svelte';
	import ComposerBorder from './border.svelte';

	let {
		services,
		agent,
		settings,
		status,
		mention_title,
		focused,
		active,
		shell,
		placeholder,
		onchange,
		onready,
		onsubmit,
		onpaste,
	}: {
		services?: Pick<
			AppServices,
			'session_name' | 'workspace' | 'saved_agent_name'
		>;
		agent?: Pick<AgentSource, 'name' | 'branch'>;
		settings: Pick<
			Settings,
			'active_theme' | 'git_status' | 'git_diff'
		>;
		status: string;
		mention_title?: string;
		focused: boolean;
		active: boolean;
		shell?: ShellMode;
		placeholder: string;
		onchange: () => void;
		onready: (input: TextareaRenderable) => void;
		onsubmit: () => void;
		onpaste: (event: PasteEvent) => void;
	} = $props();

	const theme = $derived(settings.active_theme);

	const agent_name = $derived(
		agent?.name ?? services?.saved_agent_name?.(),
	);

	const dimensions = use_dimensions();
</script>

<ComposerField
	{theme}
	{active}
	{focused}
	{placeholder}
	{onchange}
	oncursor={onchange}
	{onready}
	{onsubmit}
	{onpaste}
	tint={shell && theme[shell.tone]}
	label={(hidden) =>
		composer_title(
			status,
			hidden,
			dimensions.width,
			shell,
			mention_title,
		)}
>
	{#snippet children(title)}
		<ComposerBorder
			name={agent_name ?? services?.session_name?.() ?? ''}
			tinted={!!agent_name}
			workspace={services?.workspace}
			agent_branch={agent?.branch}
			{title}
			{settings}
		/>
	{/snippet}
</ComposerField>
