// What happens to images before a request: left out while images are
// blocked, or shrunk with Pi's resizer. The conversation keeps the
// originals.
import type {
	Context,
	ImageContent,
	Message,
	TextContent,
} from '@earendil-works/pi-ai';
import { resizeImage } from '@earendil-works/pi-coding-agent';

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

async function resized(image: ImageContent): Promise<Part> {
	try {
		const result = await resizeImage(
			Buffer.from(image.data, 'base64'),
			image.mimeType,
		);

		return result
			? {
					type: 'image',
					data: result.data,
					mimeType: result.mimeType,
				}
			: note(too_big_note);
	} catch {
		return note(too_big_note);
	}
}

// The context with each image fitted to 2000 by 2000 pixels and Pi's
// size limit. An image that cannot be fitted becomes a note.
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
