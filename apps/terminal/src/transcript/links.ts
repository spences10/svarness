import type { AppServices } from '@svarness/app/services';
import { safe_href } from '@svarness/views/runtime';
import { getRenderer } from 'opentui-svelte';
import {
	extension_panel,
	type ExtensionHost,
} from '../extensions/extension.ts';
import { on_text_click } from '../primitives/text-click.ts';
import FilePreview from './file-preview.svelte';

// Mouse reporting sends the click here instead of to the terminal's link handler.
export function use_links(
	services: () => AppServices | undefined,
	open_panel: ExtensionHost['open_panel'],
	report: (message: string) => void,
) {
	const renderer = getRenderer();

	return on_text_click(
		(href) => {
			const app = services();

			if (!app) return;
			// A plain press leaves an empty selection. OpenTUI would consume
			// the next Ctrl+click to extend it instead of sending a press.
			renderer.clearSelection();

			if (href.startsWith('file:')) {
				open_panel(
					extension_panel(FilePreview, {
						href,
						read: (path: string) => app.read_file(path),
					}),
				);

				return;
			}

			const url = safe_href(href);

			if (!url) return;
			void app.open_url(url).then((opened) => {
				if (!opened) report('Could not open the browser.');
			});
		},
		(x, y) => renderer.getLinkAt(x, y),
	);
}
