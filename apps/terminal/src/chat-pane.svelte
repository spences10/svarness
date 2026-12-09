<script lang="ts">
	// The scrolling conversation: the transcript, the splash while it is
	// empty, and the notices under it.
	import type { ComponentProps } from 'svelte';
	import type { Theme } from '@svarness/view';
	import NoticeBox from './notice-box.svelte';
	import type { ScrollWatch } from './scroll-watch.svelte.ts';
	import type { Settings } from './settings.svelte.ts';
	import Transcript from './transcript.svelte';
	import { version } from './version.ts';

	let {
		chat,
		theme,
		settings,
		scroll,
		welcome,
		thinking_open,
		width,
		model,
		typing,
		notice,
		startup_notice,
		peer,
	}: {
		chat: ComponentProps<typeof Transcript>['chat'] & {
			error?: string;
		};
		theme: Theme;
		settings: Pick<
			Settings,
			'splash' | 'splash_style' | 'diff_lines' | 'project'
		>;
		scroll: ScrollWatch;
		welcome?: string;
		thinking_open: boolean;
		width: number;
		// The model's label, for the splash's boot log.
		model: string;
		// The user has started a draft: the splash scatters.
		typing: boolean;
		notice: ComponentProps<typeof NoticeBox>['notice'];
		startup_notice: ComponentProps<
			typeof NoticeBox
		>['startup_notice'];
		peer: ComponentProps<typeof NoticeBox>['peer'];
	} = $props();

	// The splash's boot log: what this start is running with.
	const splash = $derived(
		settings.splash === 'off'
			? undefined
			: {
					facts: [
						{ label: 'version', value: `svarness ${version}` },
						{
							label: 'runtime',
							value: `Node ${process.versions.node}`,
						},
						{ label: 'model', value: model },
						{ label: 'workspace', value: settings.project },
					],
					animate: settings.splash === 'on',
					layout:
						settings.splash_style === 'sign'
							? ('sign' as const)
							: ('icon' as const),
					leaving: typing,
				},
	);
</script>

<scrollbox
	flexGrow={1}
	flexBasis={0}
	minHeight={1}
	scrollX={false}
	stickyScroll
	stickyStart="bottom"
	{@attach (el) => scroll.attach(el.renderable, theme)}
>
	<Transcript
		{chat}
		{theme}
		{welcome}
		{splash}
		{thinking_open}
		{width}
		max_lines={Number(settings.diff_lines) || Infinity}
	/>
	<NoticeBox
		{notice}
		{startup_notice}
		{theme}
		{peer}
		error={chat.error}
	/>
</scrollbox>
