import { catalogue_snapshot } from '#lib/server/catalogue.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

export const GET: RequestHandler = async () =>
	Response.json(await catalogue_snapshot());
