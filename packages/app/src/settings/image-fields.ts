import type { ImagePolicy } from '@svarness/domain';
import type { Field, Settings } from './settings.svelte.ts';

export type ImageSettingKey = 'block_images' | 'resize_images';

// The image rows of the settings panel. What they do:
// packages/model/src/images.ts.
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
		hint: 'Shrink an image to fit 2000 by 2000 pixels before it goes to the model. Smaller requests; fine detail may be lost. A smaller image is sent as it is.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
];

// What the image settings say now, read at each request.
export const image_policy = (
	settings: Pick<Settings, ImageSettingKey>,
): ImagePolicy => ({
	block: settings.block_images === 'on',
	resize: settings.resize_images === 'on',
});
