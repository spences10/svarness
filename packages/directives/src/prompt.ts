import { specs, type DirectiveSpec } from './specs.ts';

function line(spec: DirectiveSpec) {
	const args = Object.entries(spec.args).map(([key, arg]) => {
		let shown = 'text';

		if (arg.type === 'enum') shown = arg.values!.join('|');
		else if (arg.type === 'number') shown = 'number';

		return arg.required ? `${key}=${shown}` : `[${key}=${shown}]`;
	});

	return (
		`- ${spec.name} (${spec.kind}${args.length ? ', ' + args.join(' ') : ''}): ${spec.description}` +
		(spec.body ? ` Body: ${spec.body}.` : '') +
		'\n' +
		spec.example.replace(/^/gm, '    ')
	);
}

function group(kind: DirectiveSpec['kind']) {
	return specs
		.filter((spec) => !spec.internal && spec.kind === kind)
		.map(line)
		.join('\n');
}

// Generated from the specs, so the prompt and the validator cannot disagree.
export const directives_prompt =
	'You can place small components in a reply with directives. ' +
	'Quote values that contain spaces. Arguments in [brackets] are optional. ' +
	'Components only show data: never put code or HTML in them. Use them when they make the answer clearer, not on every reply.\n' +
	'Inline (one colon): :name[label](key=value) inside a sentence. Use a short plain label.\n' +
	group('inline') +
	'\nContainers (three colons): :::name(key=value, ...) on its own line, the body, then ::: on its own line. Never open a container with only two colons.\n' +
	group('container') +
	'\nLeaves (two colons): ::name(key=value, ...) on one line, no body or closing marker.\n' +
	group('leaf') +
	'\nNever write ::change, ::check, ::widget, ::skill or ::view; the app inserts them where edits, checks, watched widgets, loaded skills and views happen.';
