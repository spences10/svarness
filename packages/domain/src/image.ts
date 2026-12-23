export type ImageArea =
	| 'transcript'
	| 'files'
	| 'composer'
	| 'extensions';

export type ImageAttachment = {
	name: string;
	mime: string;
	data: string;
	bytes: number;
	omitted?: boolean;
};
