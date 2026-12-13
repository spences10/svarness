// Image settings change the request. The conversation keeps the originals.
import type {
	Context,
	ImageContent,
	Message,
	TextContent,
} from '@earendil-works/pi-ai';
import { Worker } from 'node:worker_threads';
import { fit_image } from './resize-image.ts';

export const blocked_note = '[Image not sent: images are blocked.]';

export const too_big_note =
	'[Image not sent: it could not be resized small enough.]';

type Part = TextContent | ImageContent;

const note = (text: string): TextContent => ({ type: 'text', text });

// The context with each image of a user message or tool result passed
// through `change`; anything else stays as it is.
function map_images(
	context: Context,
	change: (image: ImageContent) => Part,
): Context {
	const each = (parts: Part[]) =>
		parts.map((c) => (c.type === 'image' ? change(c) : c));

	return {
		...context,
		messages: context.messages.map((m): Message => {
			if (m.role === 'toolResult')
				return { ...m, content: each(m.content) };

			return m.role === 'user' && Array.isArray(m.content)
				? { ...m, content: each(m.content) }
				: m;
		}),
	};
}

// The context with every image replaced by a note, one per image.
export const without_images = (context: Context): Context =>
	map_images(context, () => note(blocked_note));

// Resized images by the data they came from, so a long session shrinks
// each image once, not at every request.
export type ResizeCache = Map<string, Part>;

const image_key = (image: ImageContent) =>
	`${image.mimeType}:${image.data}`;

// Keep the terminal responsive while Photon decodes and encodes. The
// published worker sits next to main.js (apps/terminal/build.ts).
async function resize_in_worker(image: ImageContent) {
	const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';

	const url = new URL(
		`./resize-worker.${extension}`,
		import.meta.url,
	);

	const worker = new Worker(url, { workerData: image, execArgv: [] });

	try {
		return await new Promise<ImageContent | null>(
			(resolve, reject) => {
				worker.on('message', (reply) => {
					if ('resized' in reply) resolve(reply.resized);
				});
				worker.once('error', reject);
				worker.once('exit', () =>
					reject(new Error('No resize result.')),
				);
			},
		);
	} finally {
		await worker.terminate();
	}
}

async function resized(image: ImageContent): Promise<Part> {
	const result = await resize_in_worker(image).catch(() =>
		fit_image(image),
	);

	return result ?? note(too_big_note);
}

// An image that cannot be fitted becomes a note.
export async function with_resized_images(
	context: Context,
	cache: ResizeCache,
): Promise<Context> {
	// The images not resized yet, once each.
	const todo = new Map<string, ImageContent>();

	map_images(context, (image) => {
		if (!cache.has(image_key(image)))
			todo.set(image_key(image), image);

		return image;
	});

	await Promise.all(
		[...todo].map(async ([key, image]) => {
			cache.set(key, await resized(image));
		}),
	);

	return map_images(
		context,
		(image) => cache.get(image_key(image)) ?? image,
	);
}
