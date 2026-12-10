import type { ViewData } from '@svarness/views';

// The data a test view shows, reactive so a test can replace it.
export class ShownData {
	data = $state<ViewData>(null);

	constructor(data: ViewData) {
		this.data = data;
	}
}
