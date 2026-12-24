import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';
import styles from './index.module.css';

interface IFeature {
    readonly title: string;
    readonly text: string;
    readonly to: string;
}

const FEATURES: readonly IFeature[] = [
    {
        title: 'Project Starter',
        text: 'One command creates a ready-to-run Playwright Test project, with a typed config and sensible defaults.',
        to: '/docs/getting-started',
    },
    {
        title: 'Page Objects',
        text: 'A small, typed BasePage and element utilities keep UI tests tidy as the suite grows.',
        to: '/api/pom',
    },
    {
        title: 'Typed API Testing',
        text: 'Generate a typed client from each OpenAPI document, and tests for its endpoints if you want them.',
        to: '/api/api',
    },
    {
        title: 'Sign-In',
        text: 'Say who a test runs as. Tokens and browser logins are fetched, saved and shared between workers.',
        to: '/docs/authentication',
    },
];

/** Landing page: hero, call-to-action buttons and feature cards. */
export default function Home(): ReactNode {
    return (
        <Layout
            title="Playwright Test Starter and Toolkit"
            description="Create a Playwright Test project with one command, with typed page objects, OpenAPI-based API testing and sign-in when you want them."
        >
            <header className={styles.hero}>
                <div className="container">
                    <h1 className={styles.title}>
                        Playwright tests, <span className={styles.accent}>bootstrapped</span>
                    </h1>
                    <p className={styles.tagline}>
                        Scaffold a ready-to-run Playwright Test project with page objects and
                        schema-typed API testing built in.
                    </p>
                    <div className={styles.buttons}>
                        <Link className="button button--primary button--lg" to="/docs/">
                            Get Started
                        </Link>
                        <Link className="button button--secondary button--lg" to="/api">
                            API Reference
                        </Link>
                    </div>
                    <pre className={styles.command}>npx pw-booty-strap my-tests</pre>
                </div>
            </header>
            <main className="container">
                <div className={styles.features}>
                    {FEATURES.map((feature) => (
                        <Link key={feature.title} className={styles.card} to={feature.to}>
                            <h2>{feature.title}</h2>
                            <p>{feature.text}</p>
                        </Link>
                    ))}
                </div>
            </main>
        </Layout>
    );
}
