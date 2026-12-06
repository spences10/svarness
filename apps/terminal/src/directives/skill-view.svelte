<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { Theme } from '@svarness/view';

	let { args, theme }: { args: DirectiveArgs; theme: Theme } =
		$props();
</script>

<box
	border={['left']}
	borderColor={theme.accent}
	paddingX={1}
	flexShrink={0}
	backgroundColor={theme.surface}
>
	<text fg={theme.accent} wrapMode="word"
		><b>Skill loaded</b>
		<span fg={theme.muted}>{String(args.name ?? '')}</span></text
	>
</box>
