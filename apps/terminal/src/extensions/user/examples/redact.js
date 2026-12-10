// Replaces likely secrets in every tool result before the model reads it.
// Copy to ~/.config/svarness/extensions/ to use it.
export default function (svarness) {
	svarness.on('tool_result', (result) => ({
		text: svarness.helpers.redact(result.text),
	}));
}
