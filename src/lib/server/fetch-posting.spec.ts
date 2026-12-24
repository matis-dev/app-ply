import { createServer, type RequestListener, type Server } from 'node:http';
import { setDefaultAutoSelectFamily, type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchPosting, isBlockedAddress, readableText, type FetchOptions } from './fetch-posting';

const signal = new AbortController().signal;
const posting = 'Wir suchen eine Entwicklerin mit Erfahrung in TypeScript und React. '.repeat(6);
const html = `<html><head><title>Job</title></head><body><nav>Menu</nav><article><h1>Senior Engineer</h1><p>${posting}</p><ul><li>Berlin</li><li>Hybrid</li></ul><script>steal()</script></article></body></html>`;
const servers: Server[] = [];

/** Serves on loopback and stands in for a public site called jobs.example. */
async function site(listener: RequestListener) {
	const server = createServer(listener);
	servers.push(server);
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	return `http://jobs.example:${(server.address() as AddressInfo).port}`;
}
const resolveTo =
	(...addresses: string[]): FetchOptions['resolve'] =>
	(_host, _options, callback) =>
		callback(
			null,
			addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
		);
const local: FetchOptions = {
	signal,
	resolve: resolveTo('127.0.0.1'),
	isBlocked: (address) => address !== '127.0.0.1' && isBlockedAddress(address)
};
const page =
	(body: string | Buffer, type = 'text/html; charset=utf-8', status = 200): RequestListener =>
	(_request, response) =>
		void response.writeHead(status, { 'content-type': type }).end(body);
const code = async (url: string, options: FetchOptions = { signal }) => {
	const result = await fetchPosting(url, options);
	return result.ok ? 'ok' : result.code;
};

afterEach(() => {
	for (const server of servers.splice(0)) {
		server.closeAllConnections();
		server.close();
	}
});

describe('private addresses', () => {
	it.each([
		'http://127.0.0.1:11434/',
		'http://2130706433/',
		'http://0x7f.1/',
		'http://0.0.0.0/',
		'http://192.168.0.1/',
		'http://169.254.169.254/latest/meta-data',
		'http://[::1]/',
		'http://[fc00::1]/',
		'http://[fe80::1]/',
		'http://[::ffff:127.0.0.1]/'
	])('blocks a link written as %s', async (url) => {
		expect(await code(url)).toBe('blocked-address');
	});
	it.each([['10.0.0.5'], ['172.20.1.1'], ['100.64.0.1'], ['::1'], ['93.184.215.14', '10.0.0.5']])(
		'blocks a public name that resolves to %s',
		async (...addresses) => {
			const options = { signal, resolve: resolveTo(...addresses) };
			expect(await code('http://jobs.example/', options)).toBe('blocked-address');
		}
	);
	it('blocks localhost through the real resolver', async () => {
		expect(await code('http://localhost:9/')).toBe('blocked-address');
	});
	it('blocks a public page that redirects to the metadata address', async () => {
		const url = await site((_request, response) =>
			response.writeHead(302, { location: 'http://169.254.169.254/' }).end()
		);
		expect(await code(url, local)).toBe('blocked-address');
	});
	it('leaves public addresses alone', () => {
		expect(isBlockedAddress('93.184.215.14')).toBe(false);
		expect(isBlockedAddress('2606:2800:21f:cb07:6820:80da:af6b:8b2c')).toBe(false);
	});
});

describe('links', () => {
	it.each(['file:///etc/passwd', 'data:text/html,hi', 'javascript:alert(1)', 'not a link'])(
		'refuses %s',
		async (url) => expect(await code(url)).toBe('invalid-url')
	);
	it('refuses a redirect to a file', async () => {
		const url = await site((_request, response) =>
			response.writeHead(302, { location: 'file:///etc/passwd' }).end()
		);
		expect(await code(url, local)).toBe('invalid-url');
	});
	it('gives up on endless redirects', async () => {
		const url = await site((_request, response) =>
			response.writeHead(302, { location: '/again' }).end()
		);
		expect(await code(url, local)).toBe('page-unreachable');
	});
});

describe('reading a page', () => {
	it('follows a redirect and returns the posting without scripts', async () => {
		let agent = '';
		const url = await site((request, response) => {
			agent = String(request.headers['user-agent'] ?? '');
			if (request.url === '/job') page(html)(request, response);
			else response.writeHead(301, { location: '/job' }).end();
		});
		const result = await fetchPosting(url, local);
		expect(agent).toBe('Mozilla/5.0 (compatible; app-ply)');
		expect(result.ok && result.data).toContain('Wir suchen eine Entwicklerin');
		expect(result.ok && result.data).toContain('Berlin\n');
		expect(result.ok && result.data).not.toContain('steal');
	});
	it('reads plain text and older character sets', async () => {
		const body = Buffer.from(posting.replace('Erfahrung', 'Verständnis'), 'latin1');
		const url = await site(page(body, 'text/plain; charset=iso-8859-1'));
		const result = await fetchPosting(url, local);
		expect(result.ok && result.data).toContain('Verständnis');
	});
	it('falls back to UTF-8 for a missing or unknown character set', async () => {
		expect(await code(await site(page(posting, 'text/plain')), local)).toBe('ok');
		expect(await code(await site(page(posting, 'text/plain; charset=nope')), local)).toBe('ok');
	});
	it.each([
		['a login wall', 401, 'text/html', html, 'page-refused'],
		['a missing page', 404, 'text/html', html, 'page-refused'],
		['a redirect that leads nowhere', 302, 'text/html', html, 'page-refused'],
		['a page filled in by JavaScript', 200, 'text/html', '<div id="app"></div>', 'unreadable'],
		['an image', 200, 'image/png', 'png', 'unreadable']
	])('reports %s', async (_name, status, type, body, expected) => {
		expect(await code(await site(page(body, type, status)), local)).toBe(expected);
	});
	it('reports a reply without a type, and a compressed reply nobody asked for', async () => {
		const untyped = await site((_request, response) => void response.end(posting));
		expect(await code(untyped, local)).toBe('unreadable');
		const zipped = await site((_request, response) =>
			response.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end('x')
		);
		expect(await code(zipped, local)).toBe('unreadable');
	});
	it('stops reading an oversized page', async () => {
		const url = await site(page(html));
		expect(await code(url, { ...local, maxBytes: 100 })).toBe('too-large');
	});
	it('stops waiting for a silent site, and when the user leaves', async () => {
		const url = await site(() => {});
		expect(await code(url, { ...local, timeoutMs: 100 })).toBe('timeout');
		expect(await code(url, { ...local, signal: AbortSignal.timeout(50) })).toBe('cancelled');
	});
	it('reports a name that does not exist, and one without addresses', async () => {
		const missing: FetchOptions['resolve'] = (_host, _options, callback) =>
			callback(new Error('ENOTFOUND'), []);
		expect(await code('http://jobs.example/', { signal, resolve: missing })).toBe(
			'page-unreachable'
		);
		expect(await code('http://jobs.example/', { signal, resolve: resolveTo() })).toBe(
			'blocked-address'
		);
	});
	it('also connects when Node asks for a single address', async () => {
		const url = await site(page(html));
		setDefaultAutoSelectFamily(false);
		try {
			expect(await code(url, local)).toBe('ok');
		} finally {
			setDefaultAutoSelectFamily(true);
		}
	});
	it('reports a site that hangs up over https', async () => {
		const url = (await site(page(html))).replace('http:', 'https:');
		expect(await code(url, local)).toBe('page-unreachable');
	});
});

describe('readableText', () => {
	it('uses the whole page when there is no article', () => {
		expect(readableText('<body><p>Short</p><p>page</p></body>')).toBe('Short\npage');
	});
	it('copes with an empty document', () => {
		expect(readableText('')).toBe('');
	});
});
