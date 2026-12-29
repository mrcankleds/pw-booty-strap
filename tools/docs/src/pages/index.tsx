import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Translate, { translate } from '@docusaurus/Translate';
import CodeBlock from '@theme/CodeBlock';
import Layout from '@theme/Layout';
import Maskman from '../components/Maskman';
import { LINKS } from '../../links';
import styles from './index.module.css';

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
        title: translate({ message: 'Flags for a New Project' }),
        features: [
            {
                title: translate({ message: 'Page Objects in a Few Lines' }),
                name: '--pom',
                text: translate({
                    message:
                        'Say what is on a page and use it by name. Dialogs, tables, menus and date pickers are ready-made.',
                }),
                to: '/docs/page-objects',
            },
            {
                title: translate({ message: 'API Calls That Check Themselves' }),
                name: '--api',
                text: translate({
                    message:
                        'Get a typed client from your OpenAPI document. A response that breaks the schema fails the test.',
                }),
                to: '/docs/api-testing',
            },
            {
                title: translate({ message: 'Sign-In, Sorted' }),
                name: '--auth',
                text: translate({
                    message:
                        'Say who a test runs as. Tokens and logins are fetched, saved, refreshed and shared between workers.',
                }),
                to: '/docs/authentication',
            },
        ],
    },
    {
        title: translate({ message: 'Commands for Any Time' }),
        features: [
            {
                title: translate({ message: 'Still Plain Playwright' }),
                name: 'add',
                text: translate({
                    message:
                        'The standard test runner, in files that are yours to edit. Add it to a project that you already have.',
                }),
                to: '/docs/existing-projects',
            },
            {
                title: translate({ message: 'Tests Written for You' }),
                name: 'generate',
                text: translate({
                    message:
                        'Get tests for every endpoint and every page, then turn off the kinds that you do not want.',
                }),
                to: '/docs/generated-tests',
            },
            {
                title: translate({ message: 'No Mess Left Behind' }),
                name: 'clean-up',
                text: translate({
                    message:
                        'Tests delete what they create through your API, even when they fail. This finds what a stopped run left.',
                }),
                to: '/docs/cleaning-up',
            },
        ],
    },
];

const WAYS_TO_HELP: readonly IEntry[] = [
    {
        title: translate({ message: 'Report a Bug' }),
        text: translate({
            message:
                'Something does not work or does not behave in accordance with how the guides say it should.',
        }),
        to: LINKS.bug,
    },
    {
        title: translate({ message: 'Suggest a Feature' }),
        text: translate({
            message: 'Tell us what gets in your way and what you think we could add to help.',
        }),
        to: LINKS.feature,
    },
    {
        title: translate({ message: 'Write Some Code' }),
        text: translate({
            message:
                'The contributor guide takes you from cloning the project through to making a pull request.',
        }),
        to: LINKS.contributing,
    },
];

/** The generated tests as they pass, with the limits that a title names set apart. */
function Results(): ReactNode {
    return (
        <ul className={styles.results} lang="en">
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
        <Layout
            title={translate({ message: 'Kick-Start Your Playwright Tests' })}
            description={translate({
                message:
                    'Create a Playwright Test project with one command. Add typed page objects, OpenAPI-based API testing, sign-in and generated tests when you want them.',
            })}
        >
            <header className={`curtain ${styles.stage} ${styles.hero}`}>
                <div className={`container ${styles.heroGrid}`}>
                    <div className={styles.lines}>
                        <h1 className={styles.title}>
                            <Translate
                                values={{
                                    start: (
                                        <span>
                                            <Translate>Kick-start</Translate>
                                        </span>
                                    ),
                                }}
                            >
                                {'{start} your Playwright tests'}
                            </Translate>
                        </h1>
                        <p className={styles.tagline}>
                            <Translate>
                                One command gives you a project with a passing test. Add typed page
                                objects, API tests and sign-in when you want them.
                            </Translate>
                        </p>
                        <CodeBlock language="bash" className={styles.ticket}>
                            npx pw-booty-strap my-tests
                        </CodeBlock>
                        <div className={styles.buttons}>
                            <Link
                                className={`button button--lg ${styles.primary}`}
                                to="/docs/getting-started"
                            >
                                <Translate>Get Started</Translate>
                            </Link>
                            <Link className={`button button--lg ${styles.secondary}`} to="/docs/">
                                <Translate>Read the Guides</Translate>
                            </Link>
                        </div>
                    </div>
                    <Maskman
                        className={styles.logo}
                        label={translate({
                            message:
                                'Maskman, a winking theatre mask who tips a red cowboy boot like a top hat',
                        })}
                        onStage
                    />
                </div>
            </header>
            <main>
                <section className={`container ${styles.section}`}>
                    <h2>
                        <Translate>Describe a Page, Get Its Tests</Translate>
                    </h2>
                    <div className={styles.pair}>
                        <div>
                            <h3>
                                <Translate>You Write</Translate>
                            </h3>
                            <CodeBlock language="ts">{SAMPLE}</CodeBlock>
                        </div>
                        <div>
                            <h3>
                                <Translate>You Get</Translate>
                            </h3>
                            <Results />
                        </div>
                    </div>
                    <p className={styles.note}>
                        <Translate
                            values={{
                                command: (
                                    <Link to="/docs/generated-ui-tests">
                                        <code>generate-ui</code>
                                    </Link>
                                ),
                            }}
                        >
                            {
                                'Real Playwright tests, written to your project by {command}. Use the same page object in tests of your own.'
                            }
                        </Translate>
                    </p>
                </section>
                <section className={`container ${styles.section}`}>
                    <h2>
                        <Translate>Take Only What You Need</Translate>
                    </h2>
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
                        <h2>
                            <Translate>Help It Grow</Translate>
                        </h2>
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
