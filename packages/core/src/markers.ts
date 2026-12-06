// Where a reply shows its edits, commands and check. The conversation appends
// one at the moment the change, command or check result is recorded; the model
// never writes them. A marker only counts when the message has that change (or
// a check), so a marker the model writes itself renders as nothing. Each
// counts once.
export const change_marker = (index: number) =>
	`\n\n::change(index=${index})\n\n`;

export const check_marker = '\n\n::check\n\n';

export const widget_marker = (id: number) =>
	`\n\n::widget(id=${id})\n\n`;

export const view_marker = (index: number) =>
	`\n\n::view(index=${index})\n\n`;
