import { specs, type DirectiveSpec } from './specs.ts';

function directive_line(spec: DirectiveSpec) {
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

// Generated from the specs, so the prompt and the validator cannot disagree.
export const directives_prompt =
	'You can place small components in a reply with directives. A leaf is one line: ::name(key=value, ...). ' +
	'A container is :::name(key=value, ...) on its own line, the body, then ::: on its own line. ' +
	'Quote values that contain spaces. Arguments in [brackets] are optional. ' +
	'Components only show data: never put code or HTML in them. Use them when they make the answer clearer, not on every reply. Directives:\n' +
	specs
		.filter((spec) => !spec.internal)
		.map(directive_line)
		.join('\n') +
	'\nNever write ::change, ::check, ::widget, ::skill or ::view; the app inserts them where edits, checks, watched widgets, loaded skills and views happen.';
