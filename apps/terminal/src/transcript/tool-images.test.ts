import { expect, test } from 'vite-plus/test';
import { real_png } from '../test/image.ts';
import { render_transcript } from './test-transcript.ts';

test.each([44, 110])(
	'restored tool images appear between the read receipt and the answer at %i columns',
	async (width) => {
		const data = real_png().toString('base64');
		const image = { type: 'image', data, mimeType: 'image/png' };

		await using ui = await render_transcript({
			width,
			messages: [
				{ role: 'user', text: 'Show the plot' },
				{
					role: 'assistant',
					text: 'Here it is.',
					reads: [
						{ at: 0, path: 'plot.png', failed: false },
						{ at: 0, tool: 'read', result: 0, failed: false },
					],
					tool_context: {
						messages: [{ role: 'toolResult', content: [image] }],
						text_end: 0,
					},
				},
			],
		});

		await ui.waitForFrame((text) =>
			/plot\.png.*[▀▄█▌▐▖▗▘▝▚▞▙▛▜▟].*Here it is\./s.test(text),
		);

		ui.settings.set('images_transcript', 'off');
		const hidden = await ui.frame('[image: read image 1]');
		expect(hidden).toContain('plot.png');
	},
);
