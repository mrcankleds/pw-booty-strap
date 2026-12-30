// Small files that are valid, for tests that have to upload one.

/** A file to upload. */
interface ISample {
    /** The ending of its name. */
    readonly ending: string;
    /** Its content, in base64 when it is not text. */
    readonly content: string;
    /** Whether the content is in base64. */
    readonly isEncoded?: boolean;
}

/** The files by media type. The images are one pixel, and the PDF is one empty page. */
const SAMPLES: ReadonlyMap<string, ISample> = new Map([
    ['text/plain', { ending: 'txt', content: 'A small file to test with.\n' }],
    ['text/csv', { ending: 'csv', content: 'id,name\n1,Sample\n' }],
    ['application/json', { ending: 'json', content: '{"name":"Sample"}\n' }],
    [
        'image/png',
        {
            ending: 'png',
            isEncoded: true,
            content:
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQz38NAAIqAXp4ksuCAAAAAElFTkSuQmCC',
        },
    ],
    [
        'image/gif',
        {
            ending: 'gif',
            isEncoded: true,
            content: 'R0lGODdhAQABAJEAAAAAAB9v6////wAAACH5BAQAAAAALAAAAAABAAEAAAICTAEAOw==',
        },
    ],
    [
        'image/jpeg',
        {
            ending: 'jpg',
            isEncoded: true,
            content:
                '/9j/4AAQSkZJRgABAQAASABIAAD/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwACAgICAgIDAgIDBQMDAwUGBQUFBQYIBgYGBgYICggICAgICAoKCgoKCgoKDAwMDAwMDg4ODg4PDw8PDw8PDw8P/9sAQwECAgIEBAQHBAQHEAsJCxAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQ/90ABAAB/9oADAMBAAIRAxEAPwDxOiiiv9MD+Nz/2Q==',
        },
    ],
    [
        'application/pdf',
        {
            ending: 'pdf',
            isEncoded: true,
            content:
                'JVBERi0xLjQKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL01lZGlhQm94WzAgMCA5OSA5OV0vUmVzb3VyY2VzPDw+Pj4+CmVuZG9iagp4cmVmCjAgNAowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1NCAwMDAwMCBuIAowMDAwMDAwMTA1IDAwMDAwIG4gCnRyYWlsZXIKPDwvU2l6ZSA0L1Jvb3QgMSAwIFI+PgpzdGFydHhyZWYKMTgyCiUlRU9GCg==',
        },
    ],
]);

/**
 * Makes a small file to upload, so that a test needs none of its own.
 *
 * @remarks
 * Text, CSV, JSON, PNG, GIF, JPEG and PDF files are valid ones. For any other type you get a file with
 * that type and a line of text in it, which an API that opens its files refuses.
 *
 * @example
 * ```ts
 * await api.shop.endpoint('/photos').post({ file: sampleFile('image/png') });
 * ```
 *
 * @param type - The media type of the file.
 * @returns The file, whose name is `sample` with the ending of its type.
 *
 * @public
 */
export function sampleFile(type = 'text/plain'): File {
    const text: ISample = { ending: 'bin', content: 'A small file to test with.\n' };
    const { ending, content, isEncoded = false } = SAMPLES.get(type) ?? text;
    const bytes = Buffer.from(content, isEncoded ? 'base64' : 'utf8');
    return new File([new Uint8Array(bytes)], `sample.${ending}`, { type });
}
