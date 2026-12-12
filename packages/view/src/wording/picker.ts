export const answer_length_hint = (length: number, limit: number) =>
	length > limit ? `Shorten your answer · ${length}/${limit}` : '';

// The line under a picker's rows, as both apps word it.
export const picker_footer = (state: {
	toggle?: boolean;
	complete?: boolean;
	legend?: string;
}) =>
	'↑/↓ browse · ' +
	(state.toggle ? 'Space toggle · ' : '') +
	(state.complete ? 'Tab complete · ' : '') +
	'Enter choose · Esc close' +
	(state.legend ? ' · ' + state.legend : '');
