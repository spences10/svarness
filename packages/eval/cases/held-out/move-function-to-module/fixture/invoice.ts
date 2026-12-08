import { format_price } from './utils';

export function invoice_line(name: string, cents: number): string {
	return `${name}: ${format_price(cents)}`;
}
