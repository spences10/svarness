export function bound(value, min, max) {
	return Math.min(Math.max(value, min), max);
}

export function format_price(cents) {
	return `$${(cents / 100).toFixed(2)}`;
}
