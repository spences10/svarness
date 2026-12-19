import {
	type ImagePolicy,
	resize_base64_bytes,
	resize_side_pixels,
} from '@svarness/domain';
import type { Field, Settings } from './settings.svelte.ts';

export type ImageSettingKey = 'block_images' | 'resize_images';

export const image_fields: readonly Field[] = [
	{
		key: 'block_images',
		label: 'Block images',
		hint: 'Send no images to the model: attached ones and those tools return become a note that images are blocked.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'resize_images',
		label: 'Resize images',
		hint: `Shrink images if either side exceeds ${resize_side_pixels} pixels or the base64 data is at least ${resize_base64_bytes / 1024 ** 2} MiB. Fine detail may be lost.`,
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
];

export const image_policy = (
	settings: Pick<Settings, ImageSettingKey>,
): ImagePolicy => ({
	block: settings.block_images === 'on',
	resize: settings.resize_images === 'on',
});
