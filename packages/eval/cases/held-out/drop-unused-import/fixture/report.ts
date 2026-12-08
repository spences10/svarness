import { format_date } from './dates';

export type Sale = { name: string; amount: number; date: Date };

export function sale_line(sale: Sale): string {
	return `${sale.name} on ${format_date(sale.date)}`;
}
