import type { ExtensionApi } from 'svarness';

export default function (svarness: ExtensionApi) {
	svarness.on('tool_result', (result) => ({
		text: svarness.helpers.redact(result.text),
	}));
}
