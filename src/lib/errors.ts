import { m } from '#lib/paraglide/messages.js';

/** Every failure the app can show. The server sends only these codes, never raw error text. */
export const errorMessages = {
	'not-installed': m.error_not_installed,
	'not-logged-in': m.error_not_logged_in,
	'rate-limited': m.error_rate_limited,
	'model-unavailable': m.error_model_unavailable,
	timeout: m.error_timeout,
	cancelled: m.error_cancelled,
	'invalid-output': m.error_invalid_output,
	failed: m.error_failed,
	'invalid-request': m.error_invalid_request,
	'helper-missing': m.error_helper_missing,
	'helper-outdated': m.error_helper_outdated,
	'invalid-url': m.error_invalid_url,
	'blocked-address': m.error_blocked_address,
	'page-refused': m.error_page_refused,
	'page-unreachable': m.error_page_unreachable,
	unreadable: m.error_unreadable,
	'too-large': m.error_too_large,
	'pdf-too-large': m.error_pdf_too_large,
	'pdf-unreadable': m.error_pdf_unreadable,
	'pdf-no-text': m.error_pdf_no_text,
	'jobs-unreachable': m.error_jobs_unreachable,
	'company-link': m.error_company_link,
	'company-unreachable': m.error_company_unreachable,
	storage: m.error_storage,
	'chrome-missing': m.error_chrome_missing,
	'render-failed': m.error_render_failed,
	'photo-unreadable': m.error_photo_unreadable,
	'backup-invalid': m.error_backup_invalid,
	'backup-too-large': m.error_backup_too_large,
	'copy-too-long': m.error_copy_too_long,
	'certificate-unreadable': m.error_certificate_unreadable,
	'certificate-protected': m.error_certificate_protected,
	'certificate-too-large': m.error_certificate_too_large,
	'certificates-full': m.error_certificates_full,
	'certificates-not-joined': m.error_certificates_not_joined
} as const;

export type ErrorCode = keyof typeof errorMessages;

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };

export const fail = (code: ErrorCode) => ({ ok: false, code }) as const;

export const isErrorCode = (value: unknown): value is ErrorCode =>
	typeof value === 'string' && Object.hasOwn(errorMessages, value);
