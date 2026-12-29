import { useLocation } from '@docusaurus/router';
import { translate } from '@docusaurus/Translate';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import useIsBrowser from '@docusaurus/useIsBrowser';
import DropdownNavbarItem from '@theme/NavbarItem/DropdownNavbarItem';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';

/** One language of the menu. */
interface ILanguage {
    /** The short name, such as `es`, which is also the `lang` of its link. */
    readonly locale: string;
    /** The flag and the name of the language, in that language. */
    readonly label: ReactNode;
    /** The page that is open now, in this language. */
    readonly url: string;
}

/** A flag from `static/img/flags`. The name of the language is beside it, so it needs no text. */
function Flag({ locale }: { readonly locale: string }): ReactNode {
    return (
        <img
            className="flag"
            src={useBaseUrl(`/img/flags/${locale}.svg`)}
            alt=""
            width={21}
            height={14}
        />
    );
}

/** The languages of the site, each with the address of the page that is open now. */
const useLanguages = (): readonly ILanguage[] => {
    const { i18n, siteConfig } = useDocusaurusContext();
    const { pathname, search, hash } = useLocation();
    const page = pathname.slice(siteConfig.baseUrl.length);
    // The build knows no search words or section, and the first render has to match what it wrote.
    const place = useIsBrowser() ? `${search}${hash}` : '';
    return i18n.locales.map((locale) => ({
        locale,
        label: (
            <>
                <Flag locale={locale} />
                {i18n.localeConfigs[locale].label}
            </>
        ),
        url: `${i18n.localeConfigs[locale].baseUrl}${page}${place}`,
    }));
};

/** The menu in the bar. Unlike the one of Docusaurus it opens with a click, and is a real button. */
function LanguageMenu({
    languages,
    title,
}: {
    readonly languages: readonly ILanguage[];
    readonly title: string;
}): ReactNode {
    const { currentLocale, localeConfigs } = useDocusaurusContext().i18n;
    const [open, setOpen] = useState(false);
    const menu = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);

    // A click or the Tab key outside the menu closes it.
    useEffect(() => {
        const leave = ({ target }: Event): void => {
            if (target instanceof Node && menu.current?.contains(target) === false) {
                setOpen(false);
            }
        };
        document.addEventListener('pointerdown', leave);
        document.addEventListener('focusin', leave);
        return () => {
            document.removeEventListener('pointerdown', leave);
            document.removeEventListener('focusin', leave);
        };
    }, []);

    const closeOnEscape = ({ key }: KeyboardEvent): void => {
        if (key === 'Escape' && open) {
            setOpen(false);
            button.current?.focus();
        }
    };

    return (
        <div
            ref={menu}
            className={`navbar__item dropdown dropdown--right ${open ? 'dropdown--show' : ''}`}
            onKeyDown={closeOnEscape}
        >
            <button
                ref={button}
                type="button"
                className="clean-btn language-button"
                aria-expanded={open}
                aria-label={`${title}: ${localeConfigs[currentLocale].label}`}
                onClick={() => {
                    setOpen(!open);
                }}
            >
                {languages.find(({ locale }) => locale === currentLocale)?.label}
            </button>
            <ul className="dropdown__menu">
                {languages.map(({ locale, label, url }) => (
                    <li key={locale}>
                        <a
                            className={`dropdown__link ${locale === currentLocale ? 'dropdown__link--active' : ''}`}
                            aria-current={locale === currentLocale ? 'true' : undefined}
                            href={url}
                            lang={locale}
                        >
                            {label}
                        </a>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** The choice of language: a menu in the bar, and a group of links where the bar folds away. */
export default function LocaleDropdownNavbarItem({
    mobile = false,
}: {
    readonly mobile?: boolean;
}): ReactNode {
    const { currentLocale } = useDocusaurusContext().i18n;
    const languages = useLanguages();
    const title = translate({
        id: 'theme.navbar.mobileLanguageDropdown.label',
        message: 'Languages',
    });
    if (!mobile) {
        return <LanguageMenu languages={languages} title={title} />;
    }
    return (
        <DropdownNavbarItem
            mobile
            label={title}
            items={languages.map(({ locale, label, url }) => ({
                label,
                lang: locale,
                to: `pathname://${url}`,
                target: '_self',
                autoAddBaseUrl: false,
                className: locale === currentLocale ? 'menu__link--active' : '',
            }))}
        />
    );
}
