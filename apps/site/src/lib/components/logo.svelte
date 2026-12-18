<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import { product } from '#lib/messaging.ts';
</script>

<span class="inline-flex items-center gap-2.5">
	<img src={brand.icon} alt="" width="28" height="28" />
	<span
		class="font-mono text-base font-semibold tracking-[-0.01em] text-foreground max-[31rem]:hidden"
	>
		{product.name}
	</span>
</span>
