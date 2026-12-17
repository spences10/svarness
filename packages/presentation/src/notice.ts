import type { DirectiveArgs } from '@svarness/directives';
import type { AnsiSpan } from './ansi-spans.ts';

export type StartupNotice = { restored?: boolean; text: string };

export type NoticePart = AnsiSpan & {
	href?: string;
	role?: 'heading' | 'failure';
};

export type NoticeDirective = {
	directive: string;
	args: DirectiveArgs;
	body?: string | string[];
};

export type NoticeLine = NoticePart[] | NoticeDirective;

export type NoticeContent = string | NoticeLine[];

export const notice_box_id = 'command-notice';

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

export function notice_parts(notice: NoticeContent): NoticeLine[] {
	if (Array.isArray(notice)) return notice;

	return notice.split('\n').map((line) =>
		line.split(/(https?:\/\/[^\s]+)/).map((text, i) => ({
			text,
			href: i % 2 === 1 ? text : undefined,
		})),
	);
}
