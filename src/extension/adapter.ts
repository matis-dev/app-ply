import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Adapter } from '@sveltejs/kit';
import { transformWithOxc } from 'vite';
import { manifest } from './manifest.ts';

const SCRIPT = /<script>([\s\S]*?)<\/script>/g;

/** Writes the built app as a folder that Chrome loads as an extension. */
export const extension = (out: string): Adapter => ({
	name: 'chrome-extension',
	async adapt(builder) {
		rmSync(out, { recursive: true, force: true });
		builder.writeClient(out);
		const page = join(out, 'index.html');
		await builder.generateFallback(page);

		// Chrome refuses scripts written into an extension's page, so SvelteKit's moves to a file.
		let count = 0;
		const html = readFileSync(page, 'utf8').replace(SCRIPT, (_whole, code: string) => {
			const name = `start-${count++}.js`;
			writeFileSync(join(out, name), code);
			return `<script src="/${name}"></script>`;
		});
		if (count !== 1 || !html.includes('<script src="/start-0.js">'))
			throw new Error(`Expected one inline script from SvelteKit, found ${count}`);
		writeFileSync(page, html);

		const source = join(import.meta.dirname, 'background.ts');
		const background = await transformWithOxc(readFileSync(source, 'utf8'), source);
		writeFileSync(join(out, 'background.js'), background.code);
		writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, '\t'));
	}
});
