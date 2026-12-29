import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import CodeBlock from '@theme/CodeBlock';
import Layout from '@theme/Layout';
import styles from './index.module.css';

const REPOSITORY = 'https://github.com/mrcankleds/pw-booty-strap';

/** The page object that the page sells. `docs-quality.test.ts` compiles it against the package. */
const SAMPLE = `import { button, definePage, textInput } from 'pw-booty-strap/pom';

export class LoginPage extends definePage({
    path: '/login',
    sections: {
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            submit: button('Sign in'),
        },
    },
}) {}`;

/** The tests that `generate-ui` writes for it. `docs-quality.test.ts` compares the titles. */
const GENERATED_TESTS = [
    'opens and shows its parts',
    'has no accessibility problems',
    'fits on a screen 320 pixels wide',
    'meets its minimum Lighthouse scores on desktop',
    'meets its minimum Lighthouse scores on mobile',
];

interface ICard {
    readonly title: string;
    readonly text: string;
    readonly to: string;
}

const FEATURES: readonly ICard[] = [
    {
        title: 'Page Objects in a Few Lines',
        text: 'Say what is on a page and use it by name. Dialogs, tables, menus and date pickers are ready-made.',
        to: '/docs/page-objects',
    },
    {
        title: 'API Calls That Check Themselves',
        text: 'Get a typed client from your OpenAPI document. A response that breaks the schema fails the test.',
        to: '/docs/api-testing',
    },
    {
        title: 'Tests Written for You',
        text: 'Generate tests for every endpoint and every page, then turn off the kinds that you do not want.',
        to: '/docs/generated-tests',
    },
    {
        title: 'Sign-In, Sorted',
        text: 'Say who a test runs as. Tokens and logins are fetched, saved, refreshed and shared between workers.',
        to: '/docs/authentication',
    },
    {
        title: 'No Mess Left Behind',
        text: 'What a test creates through your API is deleted afterwards, even when the test fails.',
        to: '/docs/cleaning-up',
    },
    {
        title: 'Still Plain Playwright',
        text: 'The standard test runner, in files that are yours to edit. Add it to a project that you already have.',
        to: '/docs/existing-projects',
    },
];

const WAYS_TO_HELP: readonly ICard[] = [
    {
        title: 'Report a Bug',
        text: 'Something does not work as the guides say it should.',
        to: `${REPOSITORY}/issues/new?template=bug-report.yml`,
    },
    {
        title: 'Suggest a Feature',
        text: 'Say what gets in your way and what would help.',
        to: `${REPOSITORY}/issues/new?template=feature-request.yml`,
    },
    {
        title: 'Write Some Code',
        text: 'The contributor guide takes you from a clone to a pull request.',
        to: `${REPOSITORY}/blob/main/CONTRIBUTING.md`,
    },
];

/** A grid of linked cards. */
function Cards({ items }: { readonly items: readonly ICard[] }): ReactNode {
    return (
        <div className={styles.cards}>
            {items.map(({ title, text, to }) => (
                <Link key={title} className={styles.card} to={to}>
                    <h3>{title}</h3>
                    <p>{text}</p>
                </Link>
            ))}
        </div>
    );
}

/** Landing page: what the package does, what you write and get, its features and how to help. */
export default function Home(): ReactNode {
    return (
        <Layout
            title="Kick-Start Your Playwright Tests"
            description="Create a Playwright Test project with one command. Add typed page objects, OpenAPI-based API testing, sign-in and generated tests when you want them."
        >
            <header className={styles.hero}>
                <div className={`container ${styles.heroGrid}`}>
                    <div>
                        <h1 className={styles.title}>
                            <span className={styles.kick}>Kick-start</span> your Playwright tests
                        </h1>
                        <p className={styles.tagline}>
                            One command gives you a project with a passing test. Add typed page
                            objects, API tests and sign-in when you want them.
                        </p>
                        <CodeBlock language="bash" className={styles.command}>
                            npx pw-booty-strap my-tests
                        </CodeBlock>
                        <div className={styles.buttons}>
                            <Link
                                className="button button--primary button--lg"
                                to="/docs/getting-started"
                            >
                                Get Started
                            </Link>
                            <Link className="button button--secondary button--lg" to="/docs/">
                                Read the Guides
                            </Link>
                        </div>
                    </div>
                    <img
                        className={styles.logo}
                        src={useBaseUrl('/img/logo.svg')}
                        alt="Maskman, a winking theatre mask who tips a red cowboy boot like a top hat"
                        width="360"
                        height="360"
                    />
                </div>
            </header>
            <main className="container">
                <section className={styles.section}>
                    <h2>Describe a Page, Get Its Tests</h2>
                    <div className={styles.pair}>
                        <div>
                            <h3>You Write</h3>
                            <CodeBlock language="ts">{SAMPLE}</CodeBlock>
                        </div>
                        <div>
                            <h3>You Get</h3>
                            <ul className={styles.tests}>
                                {GENERATED_TESTS.map((title) => (
                                    <li key={title}>{title}</li>
                                ))}
                            </ul>
                            <p>
                                Real Playwright tests, written to your project by{' '}
                                <Link to="/docs/generated-ui-tests">
                                    <code>generate-ui</code>
                                </Link>
                                . Use the same page object in tests of your own.
                            </p>
                        </div>
                    </div>
                </section>
                <section className={styles.section}>
                    <h2>Take Only What You Need</h2>
                    <Cards items={FEATURES} />
                </section>
                <section className={styles.section}>
                    <h2>Help It Grow</h2>
                    <Cards items={WAYS_TO_HELP} />
                </section>
            </main>
        </Layout>
    );
}
