<script lang="ts">
	import { skill_loaded_text } from '@svarness/view';
	import type { DirectiveArgs } from '@svarness/directives';

	let { args }: { args: DirectiveArgs } = $props();
</script>

<section class="card">
	<header>
		<strong>{skill_loaded_text}</strong>
		<span class="muted">{String(args.name ?? '')}</span>
	</header>
</section>
