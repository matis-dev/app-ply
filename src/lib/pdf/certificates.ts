import {
	EncryptedPDFError,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFNull,
	PDFNumber,
	PDFStream,
	PDFString,
	type PDFObject
} from '@cantoo/pdf-lib';
import { fail, type Result } from '../errors';
import { PDF_MAX_BYTES } from '../schemas';

const NAME_MAX = 300;
const names = (list: string) => list.split(' ').map((name) => PDFName.of(name));

/** All that a page needs to look the same. Actions, scripts, and attached files are not in here. */
const PAGE_KEYS = names('Type Parent MediaBox CropBox Rotate UserUnit Resources Contents Group');
/** Lead from a stream to files or private data. Elsewhere these can be the names of fonts. */
const STREAM_KEYS = names('A AA AF F FFilter FDecodeParms Ref OPI PieceInfo Metadata');
/** What drawing can use. `Properties` is not in here, because it can lead to files. */
const RESOURCE_KEYS = names('ExtGState ColorSpace Pattern Shading XObject Font ProcSet');
const ACTIVE_TYPES = names('Action Filespec F EmbeddedFile');
const ACTIONS = names(
	'JavaScript Launch GoTo GoToR GoToE GoToDp GoTo3DView Thread URI Sound Movie Hide Named SubmitForm ResetForm ImportData SetOCGState Rendition Trans RichMediaExecute'
);
const NOT_DRAWN = names('Popup Link FileAttachment');
const [RESOURCES, ANNOTS, TYPE, ACTION] = names('Resources Annots Type S');
const [EMBEDDED, ...FILE_NAMES] = names('EF F UF');
const [SUBTYPE, RECT, FLAGS, LOOK, NORMAL, STATE] = names('Subtype Rect F AP N AS');
const HIDDEN = 2 | 32;
/** Print, read-only, locked. */
const STAMP_FLAGS = 4 | 64 | 128;

/**
 * Whether it is an action or a file. This looks at the content, because the key that leads to it can
 * have any name, and a font can be named like an action.
 */
function isActive(object: PDFObject | undefined) {
	const dict = object instanceof PDFStream ? object.dict : object;
	if (!(dict instanceof PDFDict)) return false;
	const isText = (value: unknown) => value instanceof PDFString || value instanceof PDFHexString;
	return (
		ACTIVE_TYPES.includes(dict.lookup(TYPE) as PDFName) ||
		ACTIONS.includes(dict.lookup(ACTION) as PDFName) ||
		(dict.has(EMBEDDED) && FILE_NAMES.some((key) => isText(dict.lookup(key))))
	);
}

function cleanObject(object: PDFObject) {
	if (object instanceof PDFArray)
		object.asArray().forEach((entry, index) => {
			if (isActive(object.lookup(index))) object.set(index, PDFNull);
			else cleanObject(entry);
		});
	if (object instanceof PDFStream) {
		STREAM_KEYS.forEach((key) => object.dict.delete(key));
		cleanObject(object.dict);
	}
	if (object instanceof PDFDict) {
		const resources = object.lookup(RESOURCES);
		if (resources instanceof PDFDict)
			for (const key of resources.keys()) if (!RESOURCE_KEYS.includes(key)) resources.delete(key);
		for (const [key, value] of object.entries())
			if (isActive(object.lookup(key))) object.delete(key);
			else cleanObject(value);
	}
}

/** How an annotation looks right now, or nothing if it is not visible. */
function lookOf(annotation: PDFDict) {
	const flags = annotation.lookup(FLAGS);
	if (flags instanceof PDFNumber && flags.asNumber() & HIDDEN) return;
	if (NOT_DRAWN.includes(annotation.lookup(SUBTYPE) as PDFName)) return;
	const looks = annotation.lookup(LOOK);
	if (!(looks instanceof PDFDict)) return;
	const normal = looks.lookup(NORMAL);
	if (normal instanceof PDFStream) return looks.get(NORMAL);
	const state = annotation.lookup(STATE);
	if (
		normal instanceof PDFDict &&
		state instanceof PDFName &&
		normal.lookup(state) instanceof PDFStream
	)
		return normal.get(state);
}

/**
 * Leaves only what is drawn. Signatures, stamps, and form entries are annotations, which can carry
 * scripts, so each visible one is replaced by a new stamp that looks the same.
 */
function clean(pdf: PDFDocument) {
	for (const [, object] of pdf.context.enumerateIndirectObjects()) cleanObject(object);
	for (const { node } of pdf.getPages()) {
		const annotations = node.lookup(ANNOTS);
		const stamps = (annotations instanceof PDFArray ? annotations.asArray() : [])
			.map((entry) => pdf.context.lookup(entry))
			.filter((annotation) => annotation instanceof PDFDict)
			.map((annotation) => ({ look: lookOf(annotation), rect: annotation.lookup(RECT) }))
			.filter(({ look, rect }) => look && rect instanceof PDFArray)
			.map(({ look, rect }) =>
				pdf.context.register(
					pdf.context.obj({
						Type: 'Annot',
						Subtype: 'Stamp',
						Rect: rect,
						F: STAMP_FLAGS,
						AP: { N: look }
					})
				)
			);
		for (const key of node.keys()) if (!PAGE_KEYS.includes(key)) node.delete(key);
		if (stamps.length) node.set(ANNOTS, pdf.context.obj(stamps));
	}
}

/** The reader accepts a file that was cut off between two pages, and leaves out the rest. */
const isWhole = (bytes: Uint8Array) =>
	new TextDecoder('latin1').decode(bytes.subarray(-1024)).includes('%%EOF');

async function load(bytes: Uint8Array) {
	if (!isWhole(bytes)) throw new Error('The end of the file is missing.');
	return PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
}

/** Only pages are copied, so scripts and files that belong to the whole document stay behind. */
async function append(target: PDFDocument, bytes: Uint8Array) {
	const source = await load(bytes);
	clean(source);
	const pages = await target.copyPages(source, source.getPageIndices());
	pages.forEach((page) => target.addPage(page));
	return pages.length;
}

/** The strict reader stumbles over encrypted parts before it can say that they are encrypted. */
const isProtected = (bytes: Uint8Array) =>
	PDFDocument.load(bytes).then(
		() => false,
		(error: unknown) => error instanceof EncryptedPDFError
	);

export type CertificateFile = { name: string; pages: number; bytes: Uint8Array };

/** Joins the file once as a trial, so what is accepted here can be joined later. */
export async function readCertificate(file: File): Promise<Result<CertificateFile>> {
	if (file.size > PDF_MAX_BYTES) return fail('certificate-too-large');
	const name = (file.name.replace(/\.pdf$/i, '').trim() || file.name).slice(0, NAME_MAX);
	const bytes = new Uint8Array(await file.arrayBuffer());
	try {
		const pages = await append(await PDFDocument.create(), bytes);
		return pages ? { ok: true, data: { name, pages, bytes } } : fail('certificate-unreadable');
	} catch {
		return fail((await isProtected(bytes)) ? 'certificate-protected' : 'certificate-unreadable');
	}
}

/** Cleans here and not only on upload, because a restored backup can bring any file. */
export async function joinCertificates(pdf: Blob, files: Uint8Array[]): Promise<Result<Blob>> {
	try {
		const target = await load(new Uint8Array(await pdf.arrayBuffer()));
		for (const bytes of files) await append(target, bytes);
		const joined = new Uint8Array(await target.save());
		return { ok: true, data: new Blob([joined], { type: 'application/pdf' }) };
	} catch {
		return fail('certificates-not-joined');
	}
}
