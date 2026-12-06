// A minimal 3 x 2 PNG header followed by filler.
export function png(width = 3, height = 2, extra = 0) {
	const bytes = Buffer.alloc(33 + extra);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(
		bytes,
	);
	bytes.write('IHDR', 12);
	bytes.writeUInt32BE(width, 16);
	bytes.writeUInt32BE(height, 20);

	return bytes;
}
