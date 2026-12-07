import { format_price } from './utils.js';

export function invoice_line(name, cents) {
	return `${name}: ${format_price(cents)}`;
}
