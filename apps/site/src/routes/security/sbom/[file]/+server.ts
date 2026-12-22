import { inventories } from '#lib/server/inventories.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
	[...inventories.keys()].map((file) => ({ file }));

export const GET: RequestHandler = ({ params }) => {
	const inventory = inventories.get(params.file);

	if (!inventory) error(404);

	return new Response(inventory.text, {
		headers: { 'content-type': 'application/json; charset=utf-8' },
	});
};
