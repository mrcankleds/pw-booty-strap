import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Maskman from '../../components/Maskman';

/** The name of the site, with Maskman as a drawing instead of a picture, so that he can move. */
export default function NavbarLogo(): ReactNode {
    const { siteConfig } = useDocusaurusContext();
    return (
        <Link to="/" className="navbar__brand">
            <Maskman className="navbar__logo" />
            <b className="navbar__title">{siteConfig.title}</b>
        </Link>
    );
}
