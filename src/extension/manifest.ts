/** Chrome derives this from `key`. The helper answers to no other extension. */
export const EXTENSION_ID = 'jnflaplcdcpemkemffekpipnnckflalc';

/** Only the extension's own files run or load, and no page may connect to another address. */
const POLICY = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob:",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'none'",
	"frame-ancestors 'none'"
].join('; ');

export const manifest = {
	manifest_version: 3,
	name: 'app-ply',
	version: '0.0.1',
	description: 'A personal assistant for job applications.',
	/** The first version that knows `column-wrap` and `column-height`, which break a long CV into pages. */
	minimum_chrome_version: '145',
	/** A public key. It keeps the id the same on every computer and in every folder. */
	key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu8Y4OiIEukKE5RpUmooyBLykMglVYdwscqRkgYWGof+FRswI1zvicegUlSqTx3PiyeDhqPWK92EcrIYv+EdpVZ/psXdorr0asUKv2hBBKzIoeVJR9BZi5h+Jeoxam+2Oy1wwQdD3sCOokn+0Ws3PuBHVZNaBNeUfyhf6XYwpkLQ01XBi87ErYJ+sgjxBe6wv7CuXbD6NkO7RiAo9ZtYsiLU3eNFHA58FnVIx+j+eIAvI+AGx+LVVuyixNCnS0wHyTJsSkOrPrFOkV2cfEdyPCcWUkfWUAXO8vOeWelpG6FQ253aYSzFrQQCyDp+ozhcbk07bQiF17rBrpnYNINoj8wIDAQAB',
	permissions: ['nativeMessaging', 'unlimitedStorage'],
	background: { service_worker: 'background.js' },
	icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
	action: { default_title: 'Open app-ply' },
	content_security_policy: { extension_pages: POLICY }
};
