<script lang="ts">
	import * as Accordion from '#lib/components/ui/accordion/index.ts';

	let { paragraph }: { paragraph: HTMLParagraphElement } = $props();
</script>

<Accordion.Root type="single">
	<Accordion.Item value="sources" class="border-0">
		<Accordion.Trigger
			class="py-2 font-mono text-[0.9375rem] font-medium text-secondary-foreground"
		>
			Source files
		</Accordion.Trigger>
		<Accordion.Content hiddenUntilFound class="pb-2">
			<div {@attach (node) => node.append(paragraph)}></div>
		</Accordion.Content>
	</Accordion.Item>
</Accordion.Root>
