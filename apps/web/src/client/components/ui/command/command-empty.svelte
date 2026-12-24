<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';

	let { ...rest }: CommandPrimitive.EmptyProps = $props();
</script>

<CommandPrimitive.Empty
	data-slot="command-empty"
	class="p-6 text-center text-muted-foreground"
	{...rest}
/>
