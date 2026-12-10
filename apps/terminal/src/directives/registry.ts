import Callout from '@svarness/ui/callout.svelte';
import Chart from '@svarness/ui/chart.svelte';
import CheckView from '@svarness/ui/check-view.svelte';
import Details from '@svarness/ui/details.svelte';
import Progress from '@svarness/ui/progress.svelte';
import SkillView from '@svarness/ui/skill-view.svelte';
import Tree from '@svarness/ui/tree.svelte';
import Usage from '@svarness/ui/usage.svelte';
import type { Component } from 'svelte';
import ChangeView from './change-view.svelte';
import CommandView from './command-view.svelte';
import ViewHost from './view-host.svelte';
import WidgetView from './widget-view.svelte';

// The terminal component for each directive name in @svarness/directives. Looked up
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
		case 'command':
			return CommandView;
		case 'widget':
			return WidgetView;
		case 'skill':
			return SkillView;
		case 'view':
			return ViewHost;
	}
}
