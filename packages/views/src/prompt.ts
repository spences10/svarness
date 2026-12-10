import { max_items, max_render_items } from './runtime.ts';
import {
	max_each_depth,
	max_pad,
	max_template_bytes,
	view_components,
	view_methods,
} from './validate.ts';

const props = Object.entries(view_components)
	.map(([name, spec]) => `${name}(${spec.props.join(', ')})`)
	.join('; ');

export const view_example = {
	name: 'Package sizes',
	script:
		"const text = await tools.read({path:'package.json'});\nconst lines = text.split('\\n');\nreturn { file: 'package.json', lines: lines.length, deps: Object.keys(JSON.parse(text).dependencies ?? {}) };",
	template:
		'<Box gap={1}>\n\t<Text bold>{data.file}: {data.lines} lines</Text>\n\t{#each data.deps as dep, i (dep)}\n\t\t<Text><Span fg="gray">{i + 1}.</Span> {dep}</Text>\n\t{:else}\n\t\t<Text>No dependencies</Text>\n\t{/each}\n\t<Progress value={data.deps.length} max={20} label="deps" />\n</Box>',
};

// What the model is told about create_view.
export const views_prompt =
	'To show structured results, build a view with create_view: a script that gathers data and a template that lays it out. ' +
	'The script is a read-only codemode async function body (tools.read, tools.list) that returns a JSON value; it becomes `data`. ' +
	`The template is a restricted Svelte fragment (at most ${max_template_bytes} bytes): no <script>, <style>, HTML elements or directives. ` +
	`Components and their props: ${props}. Text, Span and Link hold text; Box holds Text and the other components; Callout, Chart, Tree and Progress take no children. ` +
	'Chart rows is an array of {label, value}; Tree paths is an array of "a/b/c" strings; Callout kind is info|tip|warning|danger; Link href must be http(s). ' +
	`Blocks: {#if}/{:else if}/{:else}, {#each list as item, i (key)} over arrays (first ${max_items} items each, nested at most ${max_each_depth} deep, and at most ${max_render_items} items in all: the top-level lists share half and the nested lists the other half, so more lists each show fewer; the rest are cut and the user sees a note, so keep a view small, and the result tells you when one was cut). ` +
	`Expressions may use data, each names, literals, template strings, arithmetic, comparison, && || ??, ?:, ! and member access (a.b, a[0], a[i] with an each index), ` +
	`and only these method calls: ${[...view_methods].join(', ')} (padStart/padEnd with a number literal width up to ${max_pad}; join with no argument or a short string literal). ` +
	'No functions, arrow functions, assignment or other calls. If the template is rejected the errors say why; fix it and call again. Example:\n' +
	`script:\n${view_example.script}\ntemplate:\n${view_example.template}`;
