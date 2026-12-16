import type { ViewData } from '@svarness/views';

export class ShownData {
	data = $state<ViewData>(null);

	constructor(data: ViewData) {
		this.data = data;
	}
}
