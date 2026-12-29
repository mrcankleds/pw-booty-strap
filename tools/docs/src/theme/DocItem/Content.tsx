import type { ComponentProps, ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Translate from '@docusaurus/Translate';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import OriginalContent from '@theme-original/DocItem/Content';
import { LINKS } from '../../../links';

/**
 * An article. In another language, a page without a translation shows in English. It says so, and
 * tells the browser, so that a screen reader reads it with an English voice.
 */
export default function DocItemContent(props: ComponentProps<typeof OriginalContent>): ReactNode {
    const { i18n } = useDocusaurusContext();
    const { metadata } = useDoc();
    const isEnglish = !metadata.source.startsWith('@site/i18n/');
    if (i18n.currentLocale === i18n.defaultLocale || !isEnglish) {
        return <OriginalContent {...props} />;
    }
    return (
        <>
            <p className="untranslated">
                <Translate
                    values={{
                        help: (
                            <Link to={LINKS.translating}>
                                <Translate>Help translate it</Translate>
                            </Link>
                        ),
                    }}
                >
                    {'This page is only in English so far. {help}.'}
                </Translate>
            </p>
            <div lang="en">
                <OriginalContent {...props} />
            </div>
        </>
    );
}
