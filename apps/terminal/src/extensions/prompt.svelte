<script lang="ts">
	import type { ExtensionPrompt } from '@svarness/domain/extension-api';
	import { get_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import { onKeyPress } from 'opentui-svelte';
	import CommandPicker from '../composer/command-picker.svelte';
	import type { PanelProps } from './extension.ts';

	let {
		spec,
		answer,
		theme,
	}: {
		spec: ExtensionPrompt;
		answer: (value?: string) => void;
	} & PanelProps = $props();

	const { Box, Text, Input } = get_primitives();

	const footer = $derived(
		spec.kind === 'busy' ? 'Esc cancel' : 'Enter submit · Esc cancel',
	);

	onKeyPress((key) => {
		if (key.defaultPrevented || key.name !== 'escape') return;
		// The field's global handler must not read props after dismissal.
		key.stopPropagation();
		key.preventDefault();
		answer();
	});
</script>

{#snippet instructions()}
	{#if spec.text}
		<Text pre wrap fg={theme.text} content={spec.text} />
	{/if}
	{#if spec.detail}
		<Text pre wrap fg={theme.muted} content={spec.detail} />
	{/if}
{/snippet}

{#snippet problem()}
	{#if spec.error}
		<Text wrap fg={theme.danger} content={spec.error} />
	{/if}
{/snippet}

<!-- A queued request can replace the previous one in the same frame.
     Reset the filter and the field even when it reuses the same spec. -->
{#key answer}
	{#if spec.kind === 'pick'}
		<Box max_width="100%" backgroundColor={theme.surface}>
			{@render instructions()}
			<CommandPicker
				title={spec.title}
				options={spec.options.map(({ id, label, description }) => ({
					id,
					label,
					description: description ?? '',
				}))}
				empty={spec.empty}
				{theme}
				onchoose={(option) => answer(option.id)}
				onclose={() => answer()}
			/>
			{@render problem()}
			{#if spec.footer}
				<Text wrap fg={theme.muted} content={spec.footer} />
			{/if}
		</Box>
	{:else}
		<PickerFrame
			title={spec.title}
			{theme}
			footer={spec.footer ?? footer}
		>
			{@render instructions()}
			{#if spec.kind !== 'busy'}
				{let value = $derived(spec.value ?? '')}
				<Box marginTop={spec.detail ? 1 : 0}>
					<Input
						focused
						masked={spec.kind === 'secret'}
						{value}
						placeholder={spec.placeholder}
						fg={theme.text}
						bg={theme.background}
						placeholder_color={theme.muted}
						cursor_color={theme.accent}
						oninput={(next) => (value = next)}
						onsubmit={() => {
							if (spec.allow_empty || value.trim()) answer(value);
						}}
					/>
				</Box>
			{/if}
			{@render problem()}
		</PickerFrame>
	{/if}
{/key}
