import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge classes at the shadcn component boundary so callers can override defaults. */
export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

export type WithoutChild<T> = T extends { child?: unknown }
	? Omit<T, 'child'>
	: T;

export type WithoutChildren<T> = T extends { children?: unknown }
	? Omit<T, 'children'>
	: T;

export type WithoutChildrenOrChild<T> = WithoutChildren<
	WithoutChild<T>
>;

export type WithElementRef<
	T,
	U extends HTMLElement = HTMLElement,
> = T & { ref?: U | null };
