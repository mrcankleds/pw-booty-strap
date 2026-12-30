// Sites that are not in English: one in French, one in Arabic, which reads from right to left, and one
// in Japanese. Each has a calendar, steps, page numbers and slides, and is drafted as well.

import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, type IUiWords } from '../../src/index.ts';
import { PAGE_LOOK_FILE, type IPageLook } from '../../src/lib/page-draft.ts';
import { removeFolder } from '../../src/lib/testing/remove-folder.ts';
import {
    Carousel,
    DatePicker,
    definePage,
    expect,
    PageReader,
    PageTests,
    Pagination,
    Stepper,
    test,
} from '../../src/pom/index.ts';
import { propertyName } from '../../src/ui/draft/naming.ts';

const SITE = 'https://site.test';

/** What a site says, in its own language. */
interface ISite {
    /** What it declares as its language. */
    readonly lang: string;
    /** The direction of its text. */
    readonly dir: 'ltr' | 'rtl';
    /** The names of its controls, as the config gives them. */
    readonly words: Readonly<Record<Exclude<keyof IUiWords, 'rotatingLabel'>, string>> &
        Required<Pick<IUiWords, 'rotatingLabel'>>;
    /** What the button of the slides says while they move, and when they do not. */
    readonly slides: readonly [stop: string, start: string];
    /** The names of its three steps. */
    readonly steps: readonly [string, string, string];
    /** The headings of its calendar, from February to April 2020. */
    readonly months: readonly [string, string, string];
    /** How its calendar writes the 14th. */
    readonly day: string;
    /** A label that a draft may use, the name that it gets in code, and a greeting that it may not use. */
    readonly draft: readonly [label: string, name: string, greeting: string];
}

const SITES: Readonly<Record<string, ISite>> = {
    French: {
        lang: 'fr',
        dir: 'ltr',
        words: {
            previous: 'Précédent',
            next: 'Suivant',
            finish: 'Terminer',
            first: 'Début',
            last: 'Fin',
            chooseDate: 'Choisir une date',
            previousMonth: 'Mois précédent',
            nextMonth: 'Mois suivant',
            rotation: 'Défilement',
            rotatingLabel: /arrêter/iu,
        },
        slides: ['Arrêter le défilement', 'Lancer le défilement'],
        steps: ['Compte', 'Livraison', 'Paiement'],
        months: ['Février 2020', 'Mars 2020', 'Avril 2020'],
        day: '14',
        draft: ['Créer un compte', 'creerUnCompte', 'Bonjour Zoé'],
    },
    Arabic: {
        lang: 'ar-EG',
        dir: 'rtl',
        words: {
            previous: 'السابق',
            next: 'التالي',
            finish: 'إنهاء',
            first: 'الأول',
            last: 'الأخير',
            chooseDate: 'اختر التاريخ',
            previousMonth: 'الشهر السابق',
            nextMonth: 'الشهر التالي',
            rotation: 'العرض',
            rotatingLabel: 'إيقاف',
        },
        slides: ['إيقاف العرض', 'تشغيل العرض'],
        steps: ['الحساب', 'الشحن', 'الدفع'],
        months: ['فبراير ٢٠٢٠', 'مارس ٢٠٢٠', 'أبريل ٢٠٢٠'],
        day: '١٤',
        draft: ['إنشاء حساب', 'إنشاءحساب', 'مرحبا سامي'],
    },
    Japanese: {
        lang: 'ja',
        dir: 'ltr',
        words: {
            previous: '戻る',
            next: '次へ',
            finish: '完了',
            first: '最初',
            last: '最後',
            chooseDate: '日付を選択',
            previousMonth: '前の月',
            nextMonth: '次の月',
            rotation: '自動再生',
            rotatingLabel: '停止',
        },
        slides: ['自動再生を停止', '自動再生を開始'],
        steps: ['アカウント', '配送', '支払い'],
        months: ['2020年2月', '2020年3月', '2020年4月'],
        day: '14日',
        draft: ['アカウントを作成', 'アカウントを作成', '田中様'],
    },
};

/** Writes the site. Its scripts are the same in every language. */
function htmlOf(site: ISite): string {
    const { words, steps, months, day, draft, slides } = site;
    return `<!doctype html><html lang="${site.lang}" dir="${site.dir}"><meta charset="utf-8"><title>Site</title>
<header><button>${draft[0]}</button><button>${draft[2]}</button></header>
<main>
  <div id="steps"><ol>${steps.map((step) => `<li><span>${step}</span></li>`).join('')}</ol>
    <button class="back">${words.previous}</button><button class="on">${words.next}</button>
    <button class="end">${words.finish}</button></div>
  <nav aria-label="Pages"><button class="first">${words.first}</button><button class="back">${words.previous}</button>
    <a href="#1">1</a><a href="#2">2</a><a href="#3">3</a>
    <button class="on">${words.next}</button><button class="last">${words.last}</button></nav>
  <section id="slides" aria-roledescription="carousel"><button class="turn">${slides[0]}</button>
    <button class="back">${words.previous}</button><button class="on">${words.next}</button>
    ${steps.map((step) => `<div role="group" aria-roledescription="slide" aria-label="${step}">${step}</div>`).join('')}</section>
  <div id="date"><input aria-label="Date"><button class="open">${words.chooseDate}</button></div>
  <div role="dialog" aria-label="Date" hidden><button class="back">${words.previousMonth}</button><h2></h2>
    <button class="on">${words.nextMonth}</button>
    <table role="grid"><tr><td role="gridcell">${day}</td></tr></table></div>
</main>
<script>
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  /** Lets the two buttons in a part of the page choose one of three. */
  const choose = (root, show) => {
    let at = 0;
    const go = (to) => { at = Math.max(0, Math.min(2, to)); show(at); };
    root.querySelector('.back').onclick = () => go(at - 1);
    root.querySelector('.on').onclick = () => go(at + 1);
    go(0);
    return go;
  };
  const mark = (items, value) => (at) => items.forEach((item, index) =>
    index === at ? item.setAttribute('aria-current', value) : item.removeAttribute('aria-current'));
  const steps = document.querySelector('#steps');
  choose(steps, mark(all('li', steps), 'step'));
  steps.querySelector('.end').onclick = () => { steps.dataset.done = 'yes'; };
  const pages = document.querySelector('nav');
  const goToPage = choose(pages, mark(all('a', pages), 'page'));
  pages.querySelector('.first').onclick = () => goToPage(0);
  pages.querySelector('.last').onclick = () => goToPage(2);
  const slides = document.querySelector('#slides');
  choose(slides, (at) => all('[role=group]', slides).forEach((slide, index) => { slide.hidden = index !== at; }));
  const labels = ${JSON.stringify(slides)};
  const turn = slides.querySelector('.turn');
  turn.onclick = () => { turn.textContent = labels[1 - labels.indexOf(turn.textContent)]; };
  const dialog = document.querySelector('[role=dialog]');
  const months = ${JSON.stringify(months)};
  choose(dialog, (at) => { dialog.querySelector('h2').textContent = months[at]; });
  document.querySelector('.open').onclick = () => { dialog.hidden = false; };
  dialog.querySelector('td').onclick = () => {
    document.querySelector('input').value = dialog.querySelector('h2').textContent;
    dialog.hidden = true;
  };
</script></html>`;
}

for (const [language, site] of Object.entries(SITES)) {
    test.describe(`a site in ${language}`, () => {
        test.beforeEach(async ({ page }) => {
            // As the config of a project does it, once for all components.
            const { rotation } = site.words;
            defineConfig({
                ui: { words: { ...site.words, rotation: new RegExp(rotation, 'iu') } },
            });
            await page.route(`${SITE}/**`, async (route) =>
                route.fulfill({ contentType: 'text/html', body: htmlOf(site) }),
            );
            await page.goto(`${SITE}/`);
        });

        test.afterEach(() => {
            defineConfig({});
        });

        test('goes through steps, page numbers and slides by their words', async ({ page }) => {
            const [account, delivery, payment] = site.steps;
            const names = { account, delivery, payment };
            const stepper = new Stepper(page.locator('#steps'), { steps: names });
            const pagination = new Pagination(page.getByRole('navigation'));
            const carousel = new Carousel(page.locator('#slides'), { slides: names });

            await stepper.next();
            await stepper.expectCurrent('delivery');
            await stepper.previous();
            await stepper.expectCurrent('account');
            await stepper.finish();
            await expect(stepper.root).toHaveAttribute('data-done', 'yes');

            await pagination.next();
            await pagination.expectCurrent(2);
            await pagination.previous();
            await pagination.goToLast();
            await pagination.expectCurrent(3);
            await pagination.goToFirst();
            await pagination.expectCurrent(1);

            await carousel.next();
            await carousel.expectCurrent('delivery');
            await carousel.previous();
            await carousel.expectCurrent('account');
            await carousel.pause();
            expect(await carousel.isRotating()).toBe(false);
            await carousel.play();
        });

        test('picks a date, with the months in the language of the page', async ({ page }) => {
            const picker = new DatePicker(page.locator('#date'));

            await picker.pick(new Date(2020, 3, 14));
            await picker.expectValue(site.months[2]);
            await picker.pick(new Date(2020, 1, 14));
            await picker.expectValue(site.months[0]);
        });

        test('is drafted with names that code can use, and without greetings', async ({ web }) => {
            const [label, name, greeting] = site.draft;
            const results = await mkdtemp(join(tmpdir(), 'pb-languages-'));
            try {
                await PageReader.look({ web }, { address: `${SITE}/`, baseURL: SITE }, results);
                const text = await readFile(join(results, PAGE_LOOK_FILE), 'utf8');
                const { areas } = JSON.parse(text) as IPageLook;

                expect(areas.flatMap(({ parts }) => parts)).toContainEqual({
                    role: 'button',
                    name: label,
                });
                expect(propertyName(label)).toBe(name);
                expect(text).not.toContain(greeting);
            } finally {
                await removeFolder(results);
            }
        });

        test('passes the generated test of a small screen', async ({ web }) => {
            class SitePage extends definePage({ path: `${SITE}/` }) {}

            await new PageTests('SitePage', SitePage).expectFitsSmallScreen({ web });
        });
    });
}

test('a name that a component is given goes before that of the config', async ({ page }) => {
    defineConfig({ ui: { words: { next: 'Suivant' } } });
    try {
        await page.setContent('<button>Continuer</button><button>Suivant</button>');
        const root = page.locator('body');

        const byConfig = new Stepper(root, { steps: {} });
        const byItself = new Stepper(root, { steps: {}, next: 'Continuer' });

        await expect(byConfig.locators.nextButton).toHaveText('Suivant');
        await expect(byItself.locators.nextButton).toHaveText('Continuer');
        // The others keep their English names.
        await expect(byConfig.locators.previousButton).toHaveCount(0);
    } finally {
        defineConfig({});
    }
});

for (const [what, lang] of [
    ['a page in French whose calendar is in English', 'fr'],
    ['a page with a language that does not exist', 'not a language'],
] as const) {
    test(`picks a date on ${what}`, async ({ page }) => {
        await page.setContent(
            `<html lang="${lang}"><div id="date"><input><button>Choose date</button></div>
             <div role="dialog"><h2>May 2020</h2><button>Previous month</button><button>Next month</button>
             <table role="grid"><tr><td role="gridcell" onclick="this.closest('[role=dialog]').hidden = true">9</td></tr></table></div></html>`,
        );
        const picker = new DatePicker(page.locator('#date'));

        await picker.pick(new Date(2020, 4, 9));

        await picker.expectClosed();
    });
}
