import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Translate from '@docusaurus/Translate';
import Maskman from '../../components/Maskman';
import styles from './Content.module.css';

/** What a visitor sees at an address that has no page: where to go instead. */
export default function NotFoundContent(): ReactNode {
    return (
        <main className={`container ${styles.page}`}>
            <Maskman className={styles.logo} />
            <h1>
                <Translate>This Page Has Left the Stage</Translate>
            </h1>
            <p>
                <Translate>
                    The address may be old, or have a typing mistake in it. Search from the bar
                    above, or start from one of these:
                </Translate>
            </p>
            <ul>
                <li>
                    <Link to="/docs/getting-started">
                        <Translate>Get Started</Translate>
                    </Link>
                </li>
                <li>
                    <Link to="/docs/">
                        <Translate>All Guides</Translate>
                    </Link>
                </li>
                <li>
                    <Link to="/api">
                        <Translate>API Reference</Translate>
                    </Link>
                </li>
            </ul>
        </main>
    );
}
