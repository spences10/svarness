<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { landing_copy as copy } from '#lib/messaging.ts';
	import InstallLine from './install-line.svelte';
	import PackageManagerPicker from './package-manager-picker.svelte';

	let { node }: { node: string } = $props();
</script>

<section aria-label="Run svarness" class="grid min-w-0 gap-4">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<PackageManagerPicker />
		<a
			class="font-mono text-[0.8125rem] text-secondary-foreground no-underline hover:underline"
			href={doc_path('getting-started')}
		>
			Node.js {node}+
		</a>
	</div>
	<InstallLine description={copy.demo} args="--demo" />
	<InstallLine description={copy.run} />
</section>
