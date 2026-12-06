import Callout from '@sth/ui/Callout.svelte';
import Chart from '@sth/ui/Chart.svelte';
import Details from '@sth/ui/Details.svelte';
import Progress from '@sth/ui/Progress.svelte';
import Tree from '@sth/ui/Tree.svelte';
import Usage from '@sth/ui/Usage.svelte';
import type { Component } from 'svelte';
import ChangeView from './ChangeView.svelte';
import CheckView from './CheckView.svelte';
import ViewHost from './ViewHost.svelte';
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
		case 'view':
			return ViewHost;
	}
}
