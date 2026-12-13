// The create_view template, compiled for the browser twin by the reel build.
export const template = `<Box gap={1}>
	<Chart title="Latest run · seconds" type="bar" rows={data.steps} />
	<Box>
		<Text bold>Change since the last run</Text>
		{#each data.steps as step (step.label)}
			{#if step.value !== step.before}
				<Text>{step.label}: {step.before}s → {step.value}s</Text>
			{/if}
		{/each}
	</Box>
</Box>`;
