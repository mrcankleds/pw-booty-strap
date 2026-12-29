import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Maskman from '../../components/Maskman';
import styles from './Content.module.css';

/** What a visitor sees at an address that has no page: where to go instead. */
export default function NotFoundContent(): ReactNode {
    return (
        <main className={`container ${styles.page}`}>
            <Maskman className={styles.logo} />
            <h1>This Page Has Left the Stage</h1>
            <p>
                The address may be old, or have a typing mistake in it. Search from the bar above,
                or start from one of these:
            </p>
            <ul>
                <li>
                    <Link to="/docs/getting-started">Get Started</Link>
                </li>
                <li>
                    <Link to="/docs/">All Guides</Link>
                </li>
                <li>
                    <Link to="/api">API Reference</Link>
                </li>
            </ul>
        </main>
    );
}
