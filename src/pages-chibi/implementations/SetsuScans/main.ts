import { PageInterface } from '../../pageInterface';

const chapterTitleLink = 'main h1 > a[href^="/manga/"]';
const readerImages = 'main div:has(> div > h1 > a[href^="/manga/"]) > div.w-full.justify-center';

export const SetsuScans: PageInterface = {
  name: 'SetsuScans',
  domain: 'https://manga.saytsu.com',
  languages: ['English'],
  type: 'manga',
  urls: {
    match: ['*://manga.saytsu.com/*'],
  },
  search: 'https://manga.saytsu.com/?search={searchtermPlus}',
  sync: {
    isSyncPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('manga').run(),
          $c.url().urlPart(5).boolean().run(),
          $c.url().urlPart(5).matches('chapter[_-]?').run(),
        )
        .run();
    },
    getTitle($c) {
      return $c.querySelector(chapterTitleLink).text().trim().run();
    },
    getIdentifier($c) {
      return $c.url().urlPart(4).run();
    },
    getOverviewUrl($c) {
      return $c
        .querySelector(chapterTitleLink)
        .getAttribute('href')
        .ifNotReturn()
        .urlAbsolute()
        .run();
    },
    getEpisode($c) {
      return $c.url().urlPart(5).regex('chapter[_-]?(\\d+)', 1).number().ifNotReturn().run();
    },
    nextEpUrl($c) {
      // Prev/Next are <a> when available, otherwise <span>
      return $c
        .querySelector('main div:has(> div > select) > a:last-child')
        .getAttribute('href')
        .ifNotReturn()
        .urlAbsolute()
        .run();
    },
    readerConfig: [
      {
        current: $c => $c.querySelectorAll(readerImages).countAbove().run(),
        total: $c => $c.querySelectorAll(readerImages).length().run(),
      },
    ],
  },
  overview: {
    isOverviewPage($c) {
      return $c
        .and(
          $c.url().urlPart(4).boolean().run(),
          $c.url().urlPart(3).equals('manga').run(),
          $c.url().urlPart(5).boolean().not().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c.querySelector('#details-section h1').text().trim().run();
    },
    getIdentifier($c) {
      return $c.this('sync.getIdentifier').run();
    },
    getImage($c) {
      return $c
        .querySelector('meta[property="og:image"]')
        .ifNotReturn()
        .getAttribute('content')
        .ifNotReturn()
        .setVariable('ogImage')
        .contains($c.string('/').concat($c.this('sync.getIdentifier').run()).concat('/').run())
        .ifNotReturn()
        .getVariable('ogImage')
        .run();
    },
    uiInjection($c) {
      return $c.querySelector('#details-section div:has(> h1)').uiAfter().run();
    },
  },
  list: {
    elementsSelector($c) {
      return $c.querySelectorAll('#details-section a[href*="/chapter-"]').run();
    },
    elementUrl($c) {
      return $c.getAttribute('href').urlAbsolute().run();
    },
    elementEp($c) {
      return $c.this('list.elementUrl').this('sync.getEpisode').run();
    },
  },
  lifecycle: {
    setup($c) {
      return $c.addStyle(require('./style.less?raw').toString()).run();
    },
    ready($c) {
      return $c.detectURLChanges($c.trigger().run()).domReady().trigger().run();
    },
    syncIsReady($c) {
      return $c
        .waitUntilTrue(
          $c
            .querySelector('main select')
            .ifNotReturn()
            .elementValue()
            .equals($c.url().urlPart(5).run())
            .run(),
        )
        .trigger()
        .run();
    },
    overviewIsReady($c) {
      return $c
        .waitUntilTrue($c.querySelector('#details-section h1').boolean().run())
        .trigger()
        .run();
    },
    listChange($c) {
      return $c
        .detectChanges(
          $c.querySelectorAll('#details-section a[href*="/chapter-"]').length().run(),
          $c.trigger().run(),
        )
        .run();
    },
  },
};
