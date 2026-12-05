import type { Component } from 'svelte';
import Callout from '@sth/ui/Callout.svelte';
import Chart from '@sth/ui/Chart.svelte';
import ChangeView from './ChangeView.svelte';
import CheckView from './CheckView.svelte';
import Details from './Details.svelte';
import Progress from './Progress.svelte';
import Tree from './Tree.svelte';
import Usage from './Usage.svelte';
import WidgetView from './WidgetView.svelte';

// The terminal component for each directive name in @sth/directives. Looked up
// on use, because the components import Markdown, which imports this module.
export function component_for(
	name: string,
): Component<any> | undefined {
	switch (name) {
		case 'callout':
			return Callout;
		case 'chart':
			return Chart;
		case 'tree':
			return Tree;
		case 'progress':
			return Progress;
		case 'details':
			return Details;
		case 'usage':
			return Usage;
		case 'change':
			return ChangeView;
		case 'check':
			return CheckView;
		case 'widget':
			return WidgetView;
	}
}
