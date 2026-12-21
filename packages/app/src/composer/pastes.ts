export type Paste = { start: number; end: number; text: string };

export type PasteInput = {
	editBuffer: {
		cellOffsetToStringIndex(offset: number): number;
		stringIndexToCellOffset(index: number): number;
	};
	readonly extmarks: {
		registerType(name: string): number;
		getAllForTypeId(
			id: number,
		): { start: number; end: number; data?: string }[];
		create(mark: {
			start: number;
			end: number;
			typeId: number;
			virtual: boolean;
			data: string;
		}): number;
	};
};

export function paste_marker(text: string, id: number) {
	const lines = text.split('\n').length;

	if (lines > 10) return `[paste #${id} +${lines} lines]`;

	if (text.length > 1000)
		return `[paste #${id} ${text.length} chars]`;
}

// Native marks move with edits and undo. Never expand a marker by its spelling.
export function read_pastes({
	extmarks,
	editBuffer,
}: PasteInput): Paste[] {
	const type = extmarks.registerType('paste');

	return extmarks
		.getAllForTypeId(type)
		.flatMap(({ start, end, data }) =>
			data
				? [
						{
							start: editBuffer.cellOffsetToStringIndex(start),
							end: editBuffer.cellOffsetToStringIndex(end),
							text: data,
						},
					]
				: [],
		)
		.sort((a, b) => a.start - b.start);
}

export function mark_paste(
	{ extmarks, editBuffer }: PasteInput,
	paste: Paste,
) {
	extmarks.create({
		typeId: extmarks.registerType('paste'),
		virtual: true,
		start: editBuffer.stringIndexToCellOffset(paste.start),
		end: editBuffer.stringIndexToCellOffset(paste.end),
		data: paste.text,
	});
}

export function expand_pastes(
	text: string,
	pastes: readonly Paste[],
	until = text.length,
) {
	let result = '';
	let at = 0;

	for (const paste of pastes) {
		if (paste.end > until) break;
		result += text.slice(at, paste.start) + paste.text;
		at = paste.end;
	}

	return result + text.slice(at, until);
}

// A whole-field replacement (e.g. file completion) drops native marks.
// Retain only those in the unchanged prefix or suffix of the edit.
export function move_pastes(
	before: string,
	after: string,
	pastes: readonly Paste[],
) {
	const delta = after.length - before.length;

	return pastes.flatMap((paste) => {
		if (after.startsWith(before.slice(0, paste.end))) return [paste];

		if (!after.endsWith(before.slice(paste.start))) return [];

		return [
			{
				...paste,
				start: paste.start + delta,
				end: paste.end + delta,
			},
		];
	});
}
