<script lang="ts">
	// Test-only Box: there is no DOM here, so it "clicks" itself once while
	// rendering, before the content that depends on the handler's state.
	import type { BoxProps } from '@svarness/ui';

	let { children, onclick }: BoxProps = $props();

	// svelte-ignore state_referenced_locally
	onclick?.();
</script>

<div data-clicked={onclick ? 'yes' : undefined}>
	{@render children?.()}
</div>
