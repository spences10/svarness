<script lang="ts">
	import type { State } from '@sth/core';
	import type { Theme } from './theme';
	let { edit, theme }: { edit: State; theme: Theme } = $props();
</script>

{#if edit.phase === 'checked'}
	{@const passed = edit.result.exitCode === 0}
	<box
		border={['left']}
		borderColor={passed ? theme.success : theme.danger}
		paddingX={1}
		marginTop={1}
		flexShrink={0}
		backgroundColor={theme.surface}
	>
		<text fg={passed ? theme.success : theme.danger}
			><b>{passed ? 'Check passed' : 'Check failed'}</b></text
		>
		<text
			fg={theme.text}
			content={'Applied · ' +
				edit.proposal.path +
				(passed ? '' : ' (not rolled back)')}
		></text>
		<text fg={theme.muted} content={'Command: ' + edit.result.command}
		></text>
		<text
			fg={theme.muted}
			content={'Exit code: ' + (edit.result.exitCode ?? 'none')}
		></text>
		<text
			fg={theme.text}
			content={edit.result.output || '(no output)'}
		></text>
	</box>
{:else if edit.phase === 'error'}
	<box
		marginTop={1}
		border={['left']}
		borderColor={theme.danger}
		paddingX={1}
		flexShrink={0}
	>
		<text fg={theme.danger} content={'Edit error · ' + edit.message}
		></text>
		<text fg={theme.text}
			>{edit.applied
				? 'The edit was applied.'
				: 'No change applied.'}</text
		>
	</box>
{:else if edit.phase === 'stale'}
	<text marginTop={1} fg={theme.warning}
		>Stale proposal · The file changed. Nothing applied. Request a new
		proposal.</text
	>
{:else if edit.phase === 'declined'}
	<text marginTop={1} fg={theme.muted}
		>Declined. No change applied.</text
	>
{:else if edit.phase === 'planning'}
	<text
		marginTop={1}
		fg={theme.accent}
		content={'Planning a change to ' + edit.path + '…'}
	></text>
{:else if edit.phase === 'applying'}
	<text marginTop={1} fg={theme.warning}
		>Applying the approved edit…</text
	>
{:else if edit.phase === 'checking'}
	<text marginTop={1} fg={theme.warning}
		>Edit applied. Running your check…</text
	>
{/if}
