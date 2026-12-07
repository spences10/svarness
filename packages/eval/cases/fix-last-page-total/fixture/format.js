// Labels the range of items a page shows, for the listing footer.
export function format_range(page, page_size, total_items) {
	const first = (page - 1) * page_size + 1;
	const last = Math.min(page * page_size, total_items);

	return `${first}-${last} of ${total_items}`;
}
