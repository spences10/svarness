import type { ExtensionView } from '@svarness/domain/harness-api';
import { validate_view, type ExtensionHost } from './extension.ts';

export type SideView = {
	spec: ExtensionView;
	signal: AbortSignal;
	close(): void;
};

export class SideViews {
	current = $state.raw<SideView>();
	focused = $state(false);

	open: NonNullable<ExtensionHost['side_view']> = (spec, signal) => {
		if (signal.aborted) return;
		validate_view(spec);
		this.current?.close();

		const close = () => {
			signal.removeEventListener('abort', close);

			if (this.current?.close !== close) return;
			this.current = undefined;
			this.focused = false;
		};

		signal.addEventListener('abort', close, { once: true });
		this.current = { spec, signal, close };
		this.focused = true;
	};
}
