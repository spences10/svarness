<!-- The icon from assets/ and the name, as the README's lockup has it. -->
<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import { product } from '#lib/messaging.ts';
</script>

<span class="logo">
	<img src={brand.icon} alt="" width="28" height="28" />
	<span class="name">{product.name}</span>
</span>

<style>
	.logo {
		display: inline-flex;
		align-items: center;
		gap: 0.625rem;
	}

	/* The SVG draws its own tile and corners. */
	img {
		display: block;
	}

	.name {
		font-family: var(--font-mono);
		font-weight: 600;
		font-size: 1rem;
		letter-spacing: -0.01em;
		color: var(--text);
	}
</style>
