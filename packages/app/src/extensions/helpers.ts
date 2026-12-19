import { private_file } from './credentials.ts';
import { form_helpers } from './forms.ts';
import {
	change_report,
	legacy_diagnostics_summary,
} from '@svarness/core';
import type { HarnessApi } from '@svarness/domain/harness-api';
import {
	destructive_reason,
	git_identity,
	identity_args,
	inside,
	node_fetch,
	placeholder_note,
	redact_text,
} from '@svarness/local';
import * as v from 'valibot';

export function extension_helpers(): HarnessApi['helpers'] {
	return {
		change_report,
		diagnostics_report: (counts, sections) =>
			change_report({
				...sections,
				summary: legacy_diagnostics_summary(counts),
			}),
		private_file,
		inside,
		fetch_no_idle_timeout: (input, init) => node_fetch(input, init),
		git_identity: async (cwd) => {
			const identity = await git_identity(cwd);

			return {
				name: identity.name,
				email: identity.email,
				args: identity_args(identity),
				note: placeholder_note(identity),
			};
		},
		form: { ...form_helpers },
		text: (value) => (v.is(v.string(), value) ? value : ''),
		redact: (text) => redact_text(text).text,
		destructive: (command, cwd) => destructive_reason(command, cwd),
	};
}
