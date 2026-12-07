// Splits a listing into pages of `page_size` items.

export function page_count(total_items, page_size) {
	return Math.floor(total_items / page_size);
}

export function page_items(items, page, page_size) {
	const start = (page - 1) * page_size;

	return items.slice(start, start + page_size);
}

// How many items each page holds, first page first.
export function page_totals(total_items, page_size) {
	const totals = [];

	for (
		let page = 1;
		page <= page_count(total_items, page_size);
		page++
	)
		totals.push(
			Math.min(page_size, total_items - (page - 1) * page_size),
		);

	return totals;
}
