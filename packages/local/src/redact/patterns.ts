// Provider token formats and the marker labels masking produces. Ported
// from pi-redact (github.com/spences10/my-pi, packages/pi-redact).

/** UTF-16 offsets into the original text, with an exclusive end. */
export type RedactionSpan = {
	start: number;
	end: number;
	label: string;
};

type SecretPattern = {
	name: string;
	pattern: RegExp;
	// The capture group that is the secret; absent: the whole match.
	value_group?: number;
};

// Boundaries prevent restarting a failed variable-length match inside the
// same token (notably JWT and URI schemes). No secret prefix is kept.
export const secret_patterns: readonly SecretPattern[] = [
	{
		name: 'AWS Access Key',
		pattern: /(?<!\w)AKIA[A-Z0-9]{16}(?!\w)/g,
	},
	{
		name: 'AWS Temp Access Key',
		pattern: /(?<!\w)ASIA[A-Z0-9]{16}(?!\w)/g,
	},
	{
		name: 'Bearer Token',
		pattern: /\bBearer[ \t]+([A-Za-z0-9._~+/-]{20,}={0,2})/dgi,
		value_group: 1,
	},
	{
		name: 'OpenAI/Anthropic API Key',
		pattern: /(?<!\w)sk-[A-Za-z0-9._-]{20,}/g,
	},
	{
		name: 'Stripe Live Key',
		pattern: /(?<!\w)sk_live_[A-Za-z0-9]{20,}/g,
	},
	{
		name: 'Stripe Test Key',
		pattern: /(?<!\w)sk_test_[A-Za-z0-9]{20,}/g,
	},
	{
		name: 'Stripe Restricted Key',
		pattern: /(?<!\w)rk_(?:live|test)_[A-Za-z0-9]{20,}/g,
	},
	{
		name: 'Stripe Webhook Secret',
		pattern: /(?<!\w)whsec_[A-Za-z0-9]{20,}/g,
	},
	{
		name: 'Tavily API Key',
		pattern: /(?<!\w)tvly-[A-Za-z0-9_-]{20,}/g,
	},
	{ name: 'Brave API Key', pattern: /(?<!\w)BSA[A-Z0-9]{20,}/g },
	{
		name: 'Firecrawl API Key',
		pattern: /(?<!\w)fc-[a-f0-9]{32}(?![a-f0-9])/g,
	},
	{
		name: 'GitHub Token',
		pattern: /(?<!\w)gh[pousr]_[A-Za-z0-9]{36,}/g,
	},
	{
		name: 'GitHub Fine-grained PAT',
		pattern: /(?<!\w)github_pat_[A-Za-z0-9_]{20,}/g,
	},
	{
		name: 'JWT',
		pattern:
			/(?<![\w.-])eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![\w.-])/g,
	},
	{
		name: 'Slack Token',
		pattern: /(?<!\w)xox[baprs]-[A-Za-z0-9-]{20,}/g,
	},
	{
		name: 'GitLab Token',
		pattern: /(?<!\w)glpat-[A-Za-z0-9_-]{20,}/g,
	},
	{
		name: 'Google API Key',
		pattern: /(?<!\w)AIza[A-Za-z0-9_-]{35}(?![\w-])/g,
	},
	{ name: 'npm Token', pattern: /(?<!\w)npm_[A-Za-z0-9]{36,}/g },
	{
		name: 'SendGrid API Key',
		pattern: /(?<!\w)SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{32,}/g,
	},
	{
		name: 'Hugging Face Token',
		pattern: /(?<!\w)hf_[A-Za-z0-9]{30,}/g,
	},
	{ name: 'Groq API Key', pattern: /(?<!\w)gsk_[A-Za-z0-9]{20,}/g },
	{ name: 'xAI API Key', pattern: /(?<!\w)xai-[A-Za-z0-9_-]{20,}/g },
	{
		name: 'DigitalOcean Token',
		pattern: /(?<!\w)dop_v1_[a-f0-9]{64}(?![a-f0-9])/g,
	},
	{
		name: 'Supabase Token',
		pattern: /(?<!\w)sbp_[a-f0-9]{40}(?![a-f0-9])/g,
	},
	{
		name: 'Connection String with Password',
		pattern:
			/(?<![A-Za-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/([^:\s/?#@]*:[^@\s/?#]+)@/dgi,
		// The user and password; the scheme and host stay.
		value_group: 1,
	},
	{
		name: 'Generic Secret Phrase',
		pattern:
			/\b(?:password|passwd|secret|token|api[_-]?key)[ \t]+(?:is|was|seen|value|header)[ \t]+["']?([A-Za-z0-9._:/+=@!-]{12,})["']?/dgi,
		value_group: 1,
	},
];

// Every label a marker can carry.
const marker_labels = [
	...secret_patterns.map(({ name }) => name),
	'Known Secret',
	'Private Key',
	'Generic Password Field',
	'AWS Secret Key',
	'Kagi API Key',
	'Authorization Credential',
];

export function escape_regexp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// What replaces a secret: the label says what kind it was.
export const redaction_marker = (label: string) =>
	`[REDACTED:${label}]`;

// A marker this module produces; `[REDACTED:invented]` is not one.
export const marker_pattern = new RegExp(
	`\\[REDACTED:(?:${marker_labels.map(escape_regexp).join('|')})\\]`,
	'g',
);

const whole_marker = new RegExp(`^${marker_pattern.source}$`);

export const is_redaction_marker = (value: string) =>
	whole_marker.test(value);

// Markers and shell or template references, which name a value without
// being one.
export const is_placeholder = (value: string) =>
	is_redaction_marker(value) ||
	/^\$\{|^\$\([\s\S]*\)$|^\$[A-Za-z_][A-Za-z0-9_]*$/.test(value);

// Spans for the provider formats in the text.
export function find_pattern_spans(text: string): RedactionSpan[] {
	const spans: RedactionSpan[] = [];

	for (const { name, pattern, value_group } of secret_patterns)
		for (const match of text.matchAll(pattern)) {
			const range = match.indices?.[value_group ?? 0] ?? [
				match.index,
				match.index + match[0].length,
			];

			spans.push({ start: range[0], end: range[1], label: name });
		}

	return spans;
}
