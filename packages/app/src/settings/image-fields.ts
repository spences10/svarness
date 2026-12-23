import {
	type ImageArea,
	type ImagePolicy,
	resize_base64_bytes,
	resize_side_pixels,
} from '@svarness/domain';
import { on_off } from './options.ts';
import type { Settings } from './settings.svelte.ts';

export const image_fields = [
	{
		key: 'block_images',
		label: 'Block images',
		hint: 'Send no images to the model: attached ones and those tools return become a note that images are blocked.',
		kind: 'choice',
		options: on_off,
	},
	{
		key: 'resize_images',
		label: 'Resize images',
		hint: `Shrink images if either side exceeds ${resize_side_pixels} pixels or the base64 data is at least ${resize_base64_bytes / 1024 ** 2} MiB. Fine detail may be lost.`,
		kind: 'choice',
		options: on_off,
	},
] as const;

export const image_policy = (
	settings: Pick<Settings, (typeof image_fields)[number]['key']>,
): ImagePolicy => ({
	block: settings.block_images === 'on',
	resize: settings.resize_images === 'on',
});

const toggle = { kind: 'choice', options: on_off } as const;

export const image_display_fields = [
	{
		key: 'show_images',
		label: 'Show images',
		hint: 'Show images in the terminal. Turning this off keeps your choices below and does not change what the model receives.',
		...toggle,
	},
	{
		key: 'images_transcript',
		label: 'Transcript images',
		hint: 'Show images in messages and tool results.',
		...toggle,
	},
	{
		key: 'images_composer',
		label: 'Composer images',
		hint: 'Preview attached images before you send a message.',
		...toggle,
	},
	{
		key: 'images_files',
		label: 'File images',
		hint: 'Show images in @ previews and rendered Markdown files.',
		...toggle,
	},
	{
		key: 'images_extensions',
		label: 'Extension images',
		hint: 'Show images in extension views.',
		...toggle,
	},
	{
		key: 'remote_images',
		label: 'Remote images',
		hint: 'Fetch remote images when you click, automatically when shown, or never. Fetching contacts the image host.',
		kind: 'choice',
		options: [
			{ value: 'click', label: 'On click' },
			{ value: 'auto', label: 'Automatic' },
			{ value: 'off', label: 'Off' },
		],
	},
] as const;

export type ImageDisplaySettings = Pick<
	Settings,
	(typeof image_display_fields)[number]['key']
>;

export const show_images = (
	settings: ImageDisplaySettings,
	area: ImageArea,
) =>
	settings.show_images === 'on' &&
	settings[`images_${area}`] === 'on';

export function remote_images(
	settings: ImageDisplaySettings,
): 'click' | 'auto' | 'off' {
	const mode = settings.remote_images;

	return mode === 'auto' || mode === 'off' ? mode : 'click';
}
