<script lang="ts">
	import {
		composer_git,
		git_border,
	} from '@svarness/app/composer/git';
	import type { Settings } from '@svarness/app/settings/settings.svelte';
	import { name_label } from '@svarness/app/status';
	import { use_dimensions } from '../dimensions.ts';
	import BorderLabel from '../primitives/border-label.svelte';

	let {
		name,
		tinted,
		title,
		workspace,
		agent_branch,
		settings,
	}: {
		name: string;
		tinted: boolean;
		title: string;
		workspace?: string;
		agent_branch?: string;
		settings: Pick<
			Settings,
			'active_theme' | 'git_status' | 'git_diff'
		>;
	} = $props();

	const dimensions = use_dimensions();
	const theme = $derived(settings.active_theme);
	const status = $derived(settings.git_status !== 'off');
	const diff = $derived(settings.git_diff !== 'off');
	const checkout = $derived(composer_git(workspace, status, diff));

	// An agent in another checkout must not inherit the parent's counts.
	const summary = $derived(
		agent_branch ? { branch: agent_branch } : checkout(),
	);

	const parts = $derived(
		summary ? git_border(summary, settings, dimensions.width) : [],
	);
</script>

<BorderLabel
	corner="top-right"
	content={name_label(name, title, dimensions.width)}
	fg={tinted ? theme.background : theme.muted}
	bg={tinted ? theme.accent : undefined}
/>
<BorderLabel
	corner="bottom-left"
	content={parts.map(({ text, tone }) => ({ text, fg: theme[tone] }))}
/>
