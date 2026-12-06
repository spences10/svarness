<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';

	let { args }: { args: DirectiveArgs } = $props();
</script>

<section class="card">
	<header>
		<strong>Skill loaded</strong>
		<span class="muted">{String(args.name ?? '')}</span>
	</header>
</section>
