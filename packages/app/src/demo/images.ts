import { max_attachment_label } from '@svarness/core';
import type { Step } from './step.ts';

// A 1 x 1 PNG the tour puts in the workspace for step "Images".
export const sample_image = {
	path: 'images/sample.png',
	data: Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
		'base64',
	),
};

export const images: Step = async ({ say, head, next }) => {
	await head();
	await say(
		[
			'Messages can carry images. Drag a file into the terminal, type its path or right-click to paste the path from the clipboard. I made one for you: `images/sample.png`, inside the workspace.',
			'',
			'- The path turns into a chip such as `[Image #1]`, listed above the composer with its name and size. Backspace right after a chip removes it.',
			`- Files must be \`.png\`, \`.jpg\`, \`.jpeg\`, \`.gif\` or \`.webp\`, at most ${max_attachment_label}, and the file contents must match the type.`,
			'- Enter sends the chip with your message. A live model that takes images sees the picture; this scripted one cannot, so it only reads the header and answers with the type, size and dimensions.',
			'- The browser twin attaches by drop or paste.',
			'',
			'Try: type `what is in images/sample.png`, wait for the chip, then press Enter. Then `/rewind` to that message: the image comes back as a chip in the composer.',
			'',
			next(),
		].join('\n'),
	);
};
