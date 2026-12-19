export async function fetch_json<T>(
	url: string | URL,
	error: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(url, init);

	if (!response.ok) throw new Error(error);

	return response.json();
}

export const typing_in_field = (event: KeyboardEvent) =>
	event.ctrlKey ||
	event.metaKey ||
	event.altKey ||
	event.target instanceof HTMLInputElement ||
	event.target instanceof HTMLSelectElement ||
	event.target instanceof HTMLTextAreaElement;
