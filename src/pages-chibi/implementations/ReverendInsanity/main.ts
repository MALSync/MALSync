import type { ChibiGenerator } from 'src/chibiScript/ChibiGenerator';
import { PageInterface } from '../../pageInterface';

export const ReverendInsanity: PageInterface = {
  name: 'Reverend Insanity',
  domain: 'https://reverend-insanity-ivory.vercel.app',
  languages: ['English', 'Chinese'],
  type: 'manga',
  urls: {
    match: ['*://reverend-insanity-ivory.vercel.app/*'],
  },
  computedType: $c => $c.string('novel').run(),
  sync: {
    // Chapter 0 is the author's preface
    isSyncPage($c) {
      return $c.url().matches('^https?://[^/]+/read/0*[1-9]\\d*/?(?:[?#].*)?$').run();
    },
    getTitle($c) {
      return $c.string('Reverend Insanity').run();
    },
    getIdentifier($c) {
      return $c.string('reverend-insanity').run();
    },
    getOverviewUrl($c) {
      return $c.string('/').urlAbsolute().run();
    },
    getEpisode($c) {
      return $c.url().urlPart(4).number().run();
    },
    nextEpUrl($c) {
      return $c
        .querySelector('a[aria-label="Next chapter"]')
        .ifNotReturn()
        .getAttribute('href')
        .urlAbsolute()
        .run();
    },
    getMalUrl($c) {
      return $c.exec(getProviderUrl).run();
    },
    // The next chapter is appended below while reading, so only the current one is counted
    readerConfig: [
      {
        current: $c => $c.exec(getParagraphs).countAbove().run(),
        total: $c => $c.exec(getParagraphs).length().run(),
      },
    ],
  },
  overview: {
    isOverviewPage($c) {
      return $c.url().matches('^https?://[^/]+/?(?:[?#].*)?$').run();
    },
    getTitle($c) {
      return $c.this('sync.getTitle').run();
    },
    getIdentifier($c) {
      return $c.this('sync.getIdentifier').run();
    },
    getImage($c) {
      return $c
        .querySelector('[property="og:image"]')
        .ifNotReturn()
        .getAttribute('content')
        .ifNotReturn()
        .urlStrip()
        .run();
    },
    getMalUrl($c) {
      return $c.exec(getProviderUrl).run();
    },
    uiInjection($c) {
      return $c.querySelector('main > header').uiAfter().run();
    },
  },
  list: {
    elementsSelector($c) {
      return $c.querySelectorAll('main ol a[href^="/read/"]').run();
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
      return $c
        .detectURLChanges($c.trigger().run(), { ignoreQuery: true, ignoreAnchor: true })
        .domReady()
        .trigger()
        .run();
    },
    // An untranslated chapter has no text, and would otherwise count as read
    syncIsReady($c) {
      return $c.waitUntilTrue($c.exec(getParagraphs).length().boolean().run()).trigger().run();
    },
    // The list is fetched after hydration, which would otherwise discard the injected UI
    overviewIsReady($c) {
      return $c
        .waitUntilTrue($c.this('list.elementsSelector').length().boolean().run())
        .trigger()
        .run();
    },
    listChange($c) {
      return $c
        .detectChanges($c.querySelector('main ol').ifNotReturn().text().run(), $c.trigger().run())
        .run();
    },
  },
};

function getParagraphs($c: ChibiGenerator<unknown>) {
  return $c.querySelectorAll(
    $c
      .string('article[data-n="')
      .concat($c.url().this('sync.getEpisode').string().run())
      .concat('"] [data-i]')
      .run(),
  );
}

// The better known manhua has the same title
function getProviderUrl($c: ChibiGenerator<unknown>) {
  return $c.providerUrlUtility({ mangabakaId: $c.string('83583').run() });
}
