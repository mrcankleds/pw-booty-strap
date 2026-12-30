import type { ReactNode } from 'react';
import Head from '@docusaurus/Head';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import CodeBlock from '@theme/CodeBlock';
import Layout from '@theme/Layout';
import Maskman from '../components/Maskman';
import { LINKS } from '../../site/links';
import styles from './index.module.css';

const DESCRIPTION =
    'Create a Playwright Test project with one command. Add typed page objects, OpenAPI-based API testing, sign-in and generated tests when you want them.';

/** The package as search engines read it (https://schema.org/SoftwareSourceCode). */
function StructuredData(): ReactNode {
    const data = {
        '@context': 'https://schema.org',
        '@type': 'SoftwareSourceCode',
        name: 'pw-booty-strap',
        description: DESCRIPTION,
        url: useBaseUrl('/', { absolute: true }),
        image: useBaseUrl('/img/social-card.png', { absolute: true }),
        codeRepository: LINKS.repository,
        sameAs: LINKS.npm,
        license: 'https://spdx.org/licenses/MIT.html',
        programmingLanguage: 'TypeScript',
        runtimePlatform: 'Node.js',
    };
    return (
        <Head>
            <script type="application/ld+json">{JSON.stringify(data)}</script>
        </Head>
    );
}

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
    'fits on a small screen (320 pixels wide)',
    'can be used with only a keyboard',
    'meets its minimum Lighthouse scores on desktop (performance 50, best practices 80, SEO 80)',
    'meets its minimum Lighthouse scores on mobile (performance 50, best practices 80, SEO 80)',
];

interface IEntry {
    readonly title: string;
    readonly text: string;
    readonly to: string;
}

/** A line of the programme: also what you type to bring the feature on. */
interface IFeature extends IEntry {
    readonly name: string;
}

/** A part of the programme. */
interface IAct {
    readonly title: string;
    readonly features: readonly IFeature[];
}

/** The features as a theatre programme, in two acts: flags and commands. */
const PROGRAMME: readonly IAct[] = [
    {
        title: 'Flags for a New Project',
        features: [
            {
                title: 'Page Objects in a Few Lines',
                name: '--pom',
                text: 'Say what is on a page and use it by name. Dialogs, tables, menus and date pickers are ready-made.',
                to: '/docs/page-objects',
            },
            {
                title: 'API Calls That Check Themselves',
                name: '--api',
                text: 'Get a typed client from your OpenAPI or GraphQL schema. A response that breaks the schema fails the test.',
                to: '/docs/api-testing',
            },
            {
                title: 'Sign-In, Sorted',
                name: '--auth',
                text: 'Say who a test runs as. Tokens and logins are fetched, saved, refreshed and shared between workers.',
                to: '/docs/authentication',
            },
        ],
    },
    {
        title: 'Commands for Any Time',
        features: [
            {
                title: 'Still Plain Playwright',
                name: 'add',
                text: 'The standard test runner, in files that are yours to edit. Add it to a project that you already have.',
                to: '/docs/existing-projects',
            },
            {
                title: 'Tests Written for You',
                name: 'generate',
                text: 'Get tests for every endpoint and every page, then turn off the kinds that you do not want.',
                to: '/docs/generated-tests',
            },
            {
                title: 'No Mess Left Behind',
                name: 'clean-up',
                text: 'Tests delete what they create through your API, even when they fail. This finds what a stopped run left.',
                to: '/docs/cleaning-up',
            },
        ],
    },
];

const WAYS_TO_HELP: readonly IEntry[] = [
    {
        title: 'Report a Bug',
        text: 'Something is broken, or does not work the way the guides say it does.',
        to: LINKS.bug,
    },
    {
        title: 'Suggest a Feature',
        text: 'Tell us what gets in your way and what you think we could add to help.',
        to: LINKS.feature,
    },
    {
        title: 'Write Some Code',
        text: 'The contributor guide takes you from cloning the project through to making a pull request.',
        to: LINKS.contributing,
    },
];

/** The generated tests as they pass, with the limits that a title names set apart. */
function Results(): ReactNode {
    return (
        <ul className={styles.results}>
            {GENERATED_TESTS.map((title) => {
                const [name, limits = ''] = title.split(/ (?=\()/u);
                return (
                    <li key={title}>
                        {name} {limits !== '' && <small>{limits}</small>}
                    </li>
                );
            })}
        </ul>
    );
}

/** Landing page: what the package does, what you write and get, its features and how to help. */
export default function Home(): ReactNode {
    return (
        <Layout title="Kick-Start Your Playwright Tests" description={DESCRIPTION}>
            <StructuredData />
            <header className={`curtain ${styles.stage} ${styles.hero}`}>
                <div className={`container ${styles.heroGrid}`}>
                    <div className={styles.lines}>
                        <h1 className={styles.title}>
                            <span>Kick-start</span> your Playwright tests
                        </h1>
                        <p className={styles.tagline}>
                            One command gives you a project with a passing test. Add typed page
                            objects, API tests and sign-in when you want them.
                        </p>
                        <CodeBlock language="bash" className={styles.ticket}>
                            npx pw-booty-strap my-tests
                        </CodeBlock>
                        <div className={styles.buttons}>
                            <Link
                                className={`button button--lg ${styles.primary}`}
                                to="/docs/getting-started"
                            >
                                Get Started
                            </Link>
                            <Link className={`button button--lg ${styles.secondary}`} to="/docs/">
                                Read the Guides
                            </Link>
                        </div>
                    </div>
                    <Maskman
                        className={styles.logo}
                        label="Maskman, a winking theatre mask who tips a red cowboy boot like a top hat"
                        onStage
                    />
                </div>
            </header>
            <main>
                <section className={`container ${styles.section}`}>
                    <h2>Describe a Page, Get Its Tests</h2>
                    <div className={styles.pair}>
                        <div>
                            <h3>You Write</h3>
                            <CodeBlock language="ts">{SAMPLE}</CodeBlock>
                        </div>
                        <div>
                            <h3>You Get</h3>
                            <Results />
                        </div>
                    </div>
                    <p className={styles.note}>
                        Real Playwright tests, written to your project by{' '}
                        <Link to="/docs/generated-ui-tests">
                            <code>generate-ui</code>
                        </Link>
                        . Use the same page object in tests of your own.
                    </p>
                </section>
                <section className={`container ${styles.section}`}>
                    <h2>Take Only What You Need</h2>
                    <div className={styles.programme}>
                        {PROGRAMME.map(({ title: act, features }) => (
                            <div key={act}>
                                <h3>{act}</h3>
                                {features.map(({ title, name, text, to }) => (
                                    <Link key={title} className={styles.entry} to={to}>
                                        <div className={styles.billing}>
                                            <h4>{title}</h4>
                                            <code>{name}</code>
                                        </div>
                                        <p>{text}</p>
                                    </Link>
                                ))}
                            </div>
                        ))}
                    </div>
                </section>
                <section className={`curtain ${styles.stage} ${styles.help}`}>
                    <div className="container">
                        <h2>Help It Grow</h2>
                        <div className={styles.cards}>
                            {WAYS_TO_HELP.map(({ title, text, to }) => (
                                <Link key={title} className={styles.card} to={to}>
                                    <h3>{title}</h3>
                                    <p>{text}</p>
                                </Link>
                            ))}
                        </div>
                    </div>
                </section>
            </main>
        </Layout>
    );
}
