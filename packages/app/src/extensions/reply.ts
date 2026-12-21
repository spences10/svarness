import { reply_content } from '@svarness/core';
import type { ChatMessage, ViewRecord } from '@svarness/domain';
import type { ExtensionReplyPart } from '@svarness/domain/harness-api';
import { redact_text } from '@svarness/local';
import {
	redaction_snapshot,
	type Redact,
} from '@svarness/observability';
import * as v from 'valibot';

const string = v.string();

function view_part(
	view: ViewRecord,
	mask: Redact,
): ExtensionReplyPart {
	const name = mask(view.name);
	const template = mask(view.template);

	// Mask the JSON as a document (including sensitive field names), then
	// its decoded strings so JSON escaping cannot obscure a known value.
	try {
		const data = JSON.parse(
			mask(JSON.stringify(view.data)),
			(_, value) => (v.is(string, value) ? mask(value) : value),
		);

		return {
			type: 'view',
			name,
			template,
			data,
			...(view.error && { error: mask(view.error) }),
		};
	} catch {
		return {
			type: 'view',
			name,
			template: '',
			data: null,
			error: 'View data unavailable after masking.',
		};
	}
}

/** Copy only display content. Never pass a live message or its tool context to the extension. */
export function extension_parts(
	message: ChatMessage,
	redact?: Redact,
) {
	if (message.role !== 'assistant' || !message.views?.length) return;

	const mask = redaction_snapshot(
		redact ?? ((text) => redact_text(text).text),
	);

	const parts = reply_content(message).map(
		(piece): ExtensionReplyPart =>
			piece.type === 'markdown'
				? { type: 'markdown', content: mask(piece.content) }
				: view_part(piece, mask),
	);

	return { parts };
}
