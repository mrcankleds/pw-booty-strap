import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import { translate } from '@docusaurus/Translate';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { LINKS } from '../../../links';

/** The project in the footer: its name, the version that the site describes, and its licence. */
export default function FooterCopyright({ copyright }: { readonly copyright: string }): ReactNode {
    const { siteConfig } = useDocusaurusContext();
    const version = `v${String(siteConfig.customFields?.version)}`;
    return (
        <div className="footer__copyright">
            <p className="footer__name">
                <b>{siteConfig.title}</b>{' '}
                <Link
                    to={LINKS.changelog}
                    aria-label={`${version}: ${translate({ message: 'What changed' })}`}
                >
                    {version}
                </Link>
            </p>
            {copyright}
        </div>
    );
}
