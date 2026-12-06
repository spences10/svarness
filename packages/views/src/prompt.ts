import { MAX_ITEMS } from './runtime';
import {
	MAX_EACH_DEPTH,
	MAX_PAD,
	MAX_TEMPLATE_BYTES,
	VIEW_COMPONENTS,
	VIEW_METHODS,
} from './validate';

const props = Object.entries(VIEW_COMPONENTS)
	.map(([name, spec]) => `${name}(${spec.props.join(', ')})`)
	.join('; ');

export const VIEW_EXAMPLE = {
	name: 'Package sizes',
	script:
		"const text = await tools.read({path:'package.json'});\nconst lines = text.split('\\n');\nreturn { file: 'package.json', lines: lines.length, deps: Object.keys(JSON.parse(text).dependencies ?? {}) };",
	template:
		'<Box gap={1}>\n\t<Text bold>{data.file}: {data.lines} lines</Text>\n\t{#each data.deps as dep, i (dep)}\n\t\t<Text><Span fg="gray">{i + 1}.</Span> {dep}</Text>\n\t{:else}\n\t\t<Text>No dependencies</Text>\n\t{/each}\n\t<Progress value={data.deps.length} max={20} label="deps" />\n</Box>',
};

// What the model is told about create_view.
export const VIEWS_PROMPT =
	'To show structured results, build a view with create_view: a script that gathers data and a template that lays it out. ' +
	'The script is a read-only codemode async function body (tools.read, tools.list) that returns a JSON value; it becomes `data`. ' +
	`The template is a restricted Svelte fragment (at most ${MAX_TEMPLATE_BYTES} bytes): no <script>, <style>, HTML elements or directives. ` +
	`Components and their props: ${props}. Text, Span and Link hold text; Box holds Text and the other components; Callout, Chart, Tree and Progress take no children. ` +
	'Chart rows is an array of {label, value}; Tree paths is an array of "a/b/c" strings; Callout kind is info|tip|warning|danger; Link href must be http(s). ' +
	`Blocks: {#if}/{:else if}/{:else}, {#each list as item, i (key)} over arrays (first ${MAX_ITEMS} items, nested at most ${MAX_EACH_DEPTH} deep). ` +
	`Expressions may use data, each names, literals, template strings, arithmetic, comparison, && || ??, ?:, ! and member access (a.b, a[0], a[i] with an each index), ` +
	`and only these method calls: ${[...VIEW_METHODS].join(', ')} (padStart/padEnd with a number literal width up to ${MAX_PAD}; join with no argument or a short string literal). ` +
	'No functions, arrow functions, assignment or other calls. If the template is rejected the errors say why; fix it and call again. Example:\n' +
	`script:\n${VIEW_EXAMPLE.script}\ntemplate:\n${VIEW_EXAMPLE.template}`;
