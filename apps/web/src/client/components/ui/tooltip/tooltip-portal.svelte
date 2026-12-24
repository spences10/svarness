<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';

	let { ...rest }: TooltipPrimitive.PortalProps = $props();
</script>

<TooltipPrimitive.Portal {...rest} />
