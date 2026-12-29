/** The languages that a reader can see the samples in, with what the switch calls them. */
export const CODE_LANGUAGES = { ts: 'TypeScript', js: 'JavaScript' } as const;

export type TCodeLanguage = keyof typeof CODE_LANGUAGES;

/** Where the browser keeps the choice. */
export const STORAGE_KEY = 'code-language';

/**
 * Sets the choice on the page as `data-code`, which the stylesheet reads. It runs before anything
 * is drawn, so the samples never change in front of the reader. Storage may be blocked.
 */
export const RESTORE_SCRIPT = `try{document.documentElement.dataset.code=localStorage.getItem('${STORAGE_KEY}')||'ts'}catch{}`;
