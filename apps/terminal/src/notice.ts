export type StartupNotice = { restored?: boolean; text: string };

export type NoticePart = {
	text: string;
	href?: string;
	role?: 'heading' | 'failure';
};

export type NoticeContent = string | NoticePart[][];

// Plain notices show URLs as links; a formatted notice supplies its link labels.
export function notice_parts(notice: NoticeContent): NoticePart[][] {
	if (typeof notice !== 'string') return notice;

	return notice.split('\n').map((line) =>
		line.split(/(https?:\/\/[^\s]+)/).map((text, i) => ({
			text,
			href: i % 2 === 1 ? text : undefined,
		})),
	);
}
