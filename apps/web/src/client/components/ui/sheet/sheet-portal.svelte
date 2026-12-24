<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';

	let { ...rest }: SheetPrimitive.PortalProps = $props();
</script>

<SheetPrimitive.Portal {...rest} />
