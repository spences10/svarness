import { bound, format_price } from './utils.js';

export function cart_label(count, total_cents) {
	return `${bound(count, 0, 99)} items, ${format_price(total_cents)}`;
}
