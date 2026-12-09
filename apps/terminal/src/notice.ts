export type StartupNotice = { restored?: boolean; text: string };

// Notice text split into lines of parts, so URLs can render as links.
export function notice_parts(notice: string) {
	return notice
		.split('\n')
		.map((line) =>
			line
				.split(/(https?:\/\/[^\s]+)/)
				.map((text, i) => ({ text, url: i % 2 === 1 })),
		);
}
