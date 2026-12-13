<!-- The highlight and options occupy the same equal-width grid tracks. -->
<script lang="ts">
	let {
		selected,
		class: class_name,
	}: { selected: number; class: string } = $props();
</script>

<span
	aria-hidden="true"
	style:--selected={selected}
	class="pointer-events-none col-start-1 row-start-1 self-stretch translate-x-[calc(var(--selected)*(100%+var(--gap)))] inset-ring transition-transform duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] {class_name}"
></span>
