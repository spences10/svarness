<script lang="ts">
	import {
		composer_title,
		type ShellMode,
	} from '@svarness/app/composer';
	import type { AppServices } from '@svarness/app/services';
	import type { Settings } from '@svarness/app/settings/settings.svelte';
	import type { ConversationView } from '@svarness/domain/harness-api';
	import type {
		PasteEvent,
		TextareaRenderable,
	} from 'opentui-svelte/core';
	import { use_dimensions } from '../dimensions.ts';
	import ComposerField from '../primitives/composer-field.svelte';
	import ComposerBorder from './border.svelte';

	let {
		services,
		view,
		settings,
		status,
		mention_title,
		focused,
		expanded,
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
		view?: ConversationView;
		settings: Pick<
			Settings,
			'active_theme' | 'git_status' | 'git_diff'
		>;
		status: string;
		mention_title?: string;
		focused: boolean;
		expanded?: boolean;
		active: boolean;
		shell?: ShellMode;
		placeholder: string;
		onchange: () => void;
		onready: (input: TextareaRenderable) => void;
		onsubmit: () => void;
		onpaste: (event: PasteEvent) => void;
	} = $props();

	const theme = $derived(settings.active_theme);

	const child_name = $derived(
		view?.child.name ?? services?.saved_agent_name?.(),
	);

	const dimensions = use_dimensions();
</script>

<ComposerField
	{theme}
	{active}
	{focused}
	{expanded}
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
			name={child_name ?? services?.session_name?.() ?? ''}
			tinted={!!child_name}
			workspace={services?.workspace}
			view_branch={view?.branch}
			{title}
			{settings}
		/>
	{/snippet}
</ComposerField>
