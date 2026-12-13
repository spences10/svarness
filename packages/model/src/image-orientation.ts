import type { PhotonImage } from '@silvia-odwyer/photon-node';

// JPEG stores EXIF in an APP1 segment. WebP stores it in a RIFF chunk,
// with or without the six-byte EXIF prefix.
function exif_data(bytes: Buffer) {
	if (bytes.readUInt16BE(0) === 0xffd8) {
		let pos = 2;

		while (bytes[pos] === 0xff && pos + 4 <= bytes.length) {
			const marker = bytes[++pos];

			if (marker === 0xff) continue;

			if (marker === 0xda || marker === 0xd9) break;

			const end = pos + 1 + bytes.readUInt16BE(pos + 1);

			if (
				marker === 0xe1 &&
				bytes.toString('latin1', pos + 3, pos + 9) === 'Exif\0\0'
			)
				return bytes.subarray(pos + 9, end);

			pos = end;
		}
	}

	if (
		bytes.toString('latin1', 0, 4) !== 'RIFF' ||
		bytes.toString('latin1', 8, 12) !== 'WEBP'
	)
		return;

	let pos = 12;

	while (pos + 8 <= bytes.length) {
		const size = bytes.readUInt32LE(pos + 4);
		const end = pos + 8 + size;

		if (end > bytes.length) return;

		if (bytes.toString('latin1', pos, pos + 4) === 'EXIF') {
			const data = bytes.subarray(pos + 8, end);

			return data.toString('latin1', 0, 6) === 'Exif\0\0'
				? data.subarray(6)
				: data;
		}

		pos = end + (size % 2);
	}
}

// The orientation is a single SHORT in the first TIFF directory.
function orientation_tag(bytes: Buffer) {
	const tiff = exif_data(bytes);

	if (!tiff || tiff.length < 8) return 1;

	const view = new DataView(
		tiff.buffer,
		tiff.byteOffset,
		tiff.length,
	);

	const little = view.getUint16(0) === 0x4949;
	const start = view.getUint32(4, little);

	if (start + 2 > tiff.length) return 1;

	const end = start + 2 + view.getUint16(start, little) * 12;

	for (
		let pos = start + 2;
		pos + 12 <= Math.min(end, tiff.length);
		pos += 12
	) {
		if (view.getUint16(pos, little) === 0x0112)
			return view.getUint16(pos + 8, little);
	}

	return 1;
}

// Re-encoding drops the orientation tag, so apply it to the pixels.
// A transpose moves whole RGBA pixels without interpolating the edges.
export function orient_image(
	photon: typeof import('@silvia-odwyer/photon-node'),
	image: PhotonImage,
	bytes: Buffer,
): PhotonImage {
	const tag = orientation_tag(bytes);

	if ([2, 3, 7, 8].includes(tag)) photon.fliph(image);

	if ([3, 4, 6, 7].includes(tag)) photon.flipv(image);

	if (tag < 5 || tag > 8) return image;

	const width = image.get_width();
	const height = image.get_height();
	const pixels = new Uint32Array(image.get_raw_pixels().buffer);
	const transposed = new Uint32Array(pixels.length);

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++)
			transposed[x * height + y] = pixels[y * width + x];
	}

	return new photon.PhotonImage(
		new Uint8Array(transposed.buffer),
		height,
		width,
	);
}
