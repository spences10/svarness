import type { DirectiveArgs } from '@svarness/directives';

export type StartupNotice = { restored?: boolean; text: string };

export type NoticePart = {
	text: string;
	href?: string;
	role?: 'heading' | 'failure';
};

// Commands opt in to a block explicitly. A string body is literal text;
// an array is a list of literal items (e.g. chart rows). Neither is parsed
// as markup, even when a tool, model or session name contains a directive.
export type NoticeDirective = {
	directive: string;
	args: DirectiveArgs;
	body?: string | string[];
};

export type NoticeLine = NoticePart[] | NoticeDirective;

export type NoticeContent = string | NoticeLine[];

export const notice_box_id = 'command-notice';

// Plain text includes the contents of folded blocks and link labels.
export function notice_text(notice: NoticeContent) {
	return notice_parts(notice)
		.map((line) => {
			if (Array.isArray(line))
				return line.map((part) => part.text).join('');
			const { args, body, directive } = line;

			const label =
				args.summary ?? args.title ?? args.label ?? directive;

			if (directive === 'progress')
				return `${label}: ${args.value}/${args.max ?? 100}`;

			return [label, ...(Array.isArray(body) ? body : [body])]
				.filter(Boolean)
				.join('\n');
		})
		.join('\n');
}

// Plain notices show URLs as links; a formatted notice supplies its link labels.
export function notice_parts(notice: NoticeContent): NoticeLine[] {
	if (Array.isArray(notice)) return notice;

	return notice.split('\n').map((line) =>
		line.split(/(https?:\/\/[^\s]+)/).map((text, i) => ({
			text,
			href: i % 2 === 1 ? text : undefined,
		})),
	);
}
