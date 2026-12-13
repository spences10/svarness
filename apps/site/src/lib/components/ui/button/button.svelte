<script lang="ts" module>
	import { tv, type VariantProps } from 'tailwind-variants';
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type {
		HTMLAnchorAttributes,
		HTMLButtonAttributes,
	} from 'svelte/elements';

	const button_variants = tv({
		base: 'inline-flex shrink-0 items-center justify-center gap-2.5 rounded-lg font-mono text-sm font-medium whitespace-nowrap no-underline transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
		variants: {
			variant: {
				default:
					'bg-primary text-primary-foreground font-bold hover:bg-link',
				outline:
					'border border-border bg-background text-secondary-foreground hover:border-link hover:text-link',
				ghost: 'text-foreground hover:bg-muted hover:text-link',
				link: 'text-link underline-offset-4 hover:underline',
			},
			size: {
				default: 'h-[46px] px-5',
				sm: 'h-10 gap-2 px-3 text-[0.8125rem]',
				icon: 'size-10',
			},
		},
		compoundVariants: [{ variant: 'link', class: 'px-0' }],
		defaultVariants: { variant: 'default', size: 'default' },
	});

	type SiteButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> &
		VariantProps<typeof button_variants>;
</script>

<script lang="ts">
	let {
		class: class_name,
		variant,
		size,
		ref = $bindable(null),
		href,
		type = 'button',
		disabled,
		children,
		...rest
	}: SiteButtonProps = $props();

	const classes = $derived(
		cn(button_variants({ variant, size }), class_name),
	);
</script>

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		class={classes}
		href={disabled ? undefined : href}
		aria-disabled={disabled}
		role={disabled ? 'link' : undefined}
		tabindex={disabled ? -1 : undefined}
		{...rest}
	>
		{@render children?.()}
	</a>
{:else}
	<button
		bind:this={ref}
		data-slot="button"
		class={classes}
		{type}
		{disabled}
		{...rest}
	>
		{@render children?.()}
	</button>
{/if}
