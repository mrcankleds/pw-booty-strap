# AI Assistants

Tell your AI assistant how to use this package, so that it does not write what is already there.
[Back to the index](README.md).

**On this page:** [Purpose of the Skill](#purpose-of-the-skill) · [Adding It](#adding-it) ·
[Supported Assistants](#supported-assistants) · [Learning Mode](#learning-mode) ·
[Your Own Instructions](#your-own-instructions) ·
[Playwright's Own Agents and Skills](#playwrights-own-agents-and-skills) · [Updating It](#updating-it)

## Purpose of the Skill

An assistant that does not know a package tends to write its own helper for a table, a date picker or a
login. A **skill** is a short file that it reads when you ask for something about tests. This one says to:
- draft a page object from the running site, and not guess what is on the page
- look for a ready-made component before writing a helper
- never edit generated files, and generate them again after a change
- wait with assertions, and never for a fixed time
- run the type check and the tests before saying that it is done

It points to these guides in `node_modules`, so what the assistant reads fits the version you have. It is
plain text: it runs nothing and sends nothing. Read it before you use it, and check what your assistant
writes as you would check anyone's work.

## Adding It

For a new project:

```sh
npx pw-booty-strap my-tests --pom --ai
```

For a project you have:

```sh
npx pw-booty-strap add ai
```

Both ask which assistants you use. Where nobody can answer, as in CI, name them:

```sh
npx pw-booty-strap add ai --ai claude,codex
```

You can add it with layers too, as in `add pom ai`. Then start your assistant again in the folder of the
project, and commit the skill so that your team has it.

## Supported Assistants

It depends on the assistant and not on its model. The text is the same for all of them:

| Assistant                 | Name for `--ai` | File                                     |
| ------------------------- | --------------- | ---------------------------------------- |
| Claude Code               | `claude`        | `.claude/skills/pw-booty-strap/SKILL.md` |
| Codex                     | `codex`         | `.agents/skills/pw-booty-strap/SKILL.md` |
| GitHub Copilot            | `copilot`       | The same                                 |
| Cursor                    | `cursor`        | The same                                 |
| Antigravity or Gemini CLI | `gemini`        | The same                                 |

If yours is not listed but reads `.agents/skills`, choose `codex`. The file is in the open
[Agent Skills](https://agentskills.io) format.

In a monorepo, the skill goes in the folder that you add it to. Start the assistant there, because not
every assistant looks in the folders below its own.

## Learning Mode

If you are learning to write tests, let the assistant help without doing it all:

```sh
npx pw-booty-strap add ai --learning
```

It then explains each choice, writes the page object and the steps, and leaves the assertion to you:
deciding what a visitor should see is the part worth practising. It also asks you to make the test fail
once, so that you know it can. When you want it to write everything, delete the section **The User Is
Learning** from the skill.

## Your Own Instructions

An `AGENTS.md` or `CLAUDE.md` that you have is never changed. `add` prints one line that you can put there,
to make sure that the skill is used:

```text
For Playwright tests, use the pw-booty-strap skill.
```

The skill is yours to edit. Add what your team agrees on, such as names, or which user a test signs in as.

## Playwright's Own Agents and Skills

Playwright has [agents](https://playwright.dev/docs/test-agents) that plan, write and repair tests, and
skills for its command line. They work beside this skill, in folders of their own:

```sh
npx playwright init-agents --loop=claude
npx playwright init-skills
```

They know Playwright. This skill adds what they cannot know: the page objects, components and commands of
this package.

## Updating It

`add` never replaces a file. For the skill of a newer version, move yours away, run `add ai` again and copy
over what you had added. The guides that it points to are updated with the package.
