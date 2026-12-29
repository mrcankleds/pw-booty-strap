import { translate } from '@docusaurus/Translate';
import { type MouseEvent, type ReactNode, useSyncExternalStore } from 'react';
import { CODE_LANGUAGES, STORAGE_KEY, type TCodeLanguage } from '../../code-language';
import styles from './CodeLanguage.module.css';

const LANGUAGES = Object.keys(CODE_LANGUAGES) as TCodeLanguage[];

/** The choice is kept on the page itself, so every switch reads it from there. */
const watch = (changed: () => void): (() => void) => {
    const observer = new MutationObserver(changed);
    observer.observe(document.documentElement, { attributeFilter: ['data-code'] });
    return () => {
        observer.disconnect();
    };
};

const chosenNow = (): TCodeLanguage =>
    document.documentElement.dataset.code === 'js' ? 'js' : 'ts';

/** Remembers the choice. A browser that blocks storage still changes the page that is open. */
const save = (language: TCodeLanguage): void => {
    try {
        localStorage.setItem(STORAGE_KEY, language);
    } catch {
        // Nothing to do: the choice lasts until the page is closed.
    }
};

/** Shows every sample in one language, and keeps the switch that was used where it is. */
const choose = (
    language: TCodeLanguage,
    { currentTarget }: MouseEvent<HTMLButtonElement>,
): void => {
    const before = currentTarget.getBoundingClientRect().top;
    document.documentElement.dataset.code = language;
    save(language);
    // Samples above this one may have grown or shrunk.
    window.scrollBy(0, currentTarget.getBoundingClientRect().top - before);
};

/** A sample in both languages, with the switch that changes every sample of the site. */
export default function CodeLanguage({ children }: { readonly children: ReactNode }): ReactNode {
    const chosen = useSyncExternalStore(watch, chosenNow, () => 'ts');
    return (
        <div className={styles.sample}>
            <div
                className={styles.switch}
                role="group"
                aria-label={translate({ message: 'Language of the samples' })}
            >
                {LANGUAGES.map((language) => (
                    <button
                        key={language}
                        type="button"
                        className="clean-btn"
                        aria-pressed={chosen === language}
                        onClick={(event) => {
                            choose(language, event);
                        }}
                    >
                        {CODE_LANGUAGES[language]}
                    </button>
                ))}
            </div>
            {children}
        </div>
    );
}
