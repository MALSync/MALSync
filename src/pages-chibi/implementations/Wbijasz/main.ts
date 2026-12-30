import type { ChibiGenerator } from '../../../chibiScript/ChibiGenerator';
import type { PageInterface } from '../../pageInterface';

export const Wbijasz: PageInterface = {
  name: 'Wbijasz',
  type: 'anime',
  domain: 'https://wbijasz.pl',
  languages: ['Polish'],
  urls: {
    match: ['*://wbijasz.pl/*'],
  },
  search: 'https://wbijasz.pl/series?q={searchtermPlus}',
  sync: {
    isSyncPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('series').run(),
          $c.url().urlPart(5).equals('watch').run(),
          $c.url().urlPart(6).boolean().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c
        .querySelector('span.text-sm.font-bold.text-white.truncate')
        .ifNotReturn()
        .text()
        .trim()
        .run();
    },
    getIdentifier($c) {
      return $c.url().urlPart(4).run();
    },
    getOverviewUrl($c) {
      return $c.string('/series/').concat($c.this('sync.getIdentifier').run()).urlAbsolute().run();
    },
    nextEpUrl($c) {
      return $c
        .querySelector('a[title="Następny odcinek"]')
        .ifNotReturn()
        .getAttribute('href')
        .urlAbsolute()
        .run();
    },
    getEpisode($c) {
      return $c.url().urlPart(6).number().run();
    },
    uiInjection($c) {
      return $c
        .querySelector('span.text-sm.font-bold.text-white.truncate')
        .ifNotReturn()
        .parent()
        .uiAfter()
        .run();
    },
  },
  overview: {
    isOverviewPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('series').run(),
          $c.url().urlPart(4).boolean().run(),
          $c.url().urlPart(5).boolean().not().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c.querySelector('h1').ifNotReturn().text().trim().run();
    },
    getIdentifier($c) {
      return $c.url().urlPart(4).run();
    },
    getImage($c) {
      return getSeriesJson($c).get('image').ifNotReturn().run();
    },
    uiInjection($c) {
      return $c.querySelector('h1').ifNotReturn().uiAfter().run();
    },
  },
  list: {
    elementsSelector($c) {
      return $c.querySelectorAll('a[href*="/watch/"]').run();
    },
    elementUrl($c) {
      return $c.getAttribute('href').ifNotReturn().urlAbsolute().run();
    },
    elementEp($c) {
      return $c.getAttribute('href').ifNotReturn().regex('/watch/(\\d+)', 1).number().run();
    },
  },
  lifecycle: {
    setup($c) {
      return $c.addStyle(require('./style.less?raw').toString()).run();
    },
    ready($c) {
      return $c.detectURLChanges($c.trigger().run()).domReady().trigger().run();
    },
  },
};

function getSeriesJson($c: ChibiGenerator<unknown>) {
  return $c
    .querySelectorAll('script[type="application/ld+json"]')
    .arrayFind(script => script.text().contains('"TVSeries"').run())
    .ifNotReturn()
    .text()
    .jsonParse();
}
