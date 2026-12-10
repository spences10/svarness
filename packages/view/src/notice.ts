// What a command says back under the transcript: lines of parts, or plain
// text whose URLs become links.

export type StartupNotice = { restored?: boolean; text: string };

export type NoticePart = {
	text: string;
	href?: string;
	role?: 'heading' | 'failure';
};

export type NoticeContent = string | NoticePart[][];

export const notice_box_id = 'command-notice';

// Plain notices show URLs as links; a formatted notice supplies its link labels.
export function notice_parts(notice: NoticeContent): NoticePart[][] {
	if (Array.isArray(notice)) return notice;

	return notice.split('\n').map((line) =>
		line.split(/(https?:\/\/[^\s]+)/).map((text, i) => ({
			text,
			href: i % 2 === 1 ? text : undefined,
		})),
	);
}
