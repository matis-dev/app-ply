/** Saves a file the way a clicked download link does. */
export function download(file: Blob, name: string) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(file);
	link.download = name;
	link.click();
	// The browser needs the address until it has started reading the file.
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
