import type { ChibiGenerator } from '../../../chibiScript/ChibiGenerator';
import { PageInterface } from '../../pageInterface';

export const PrimeVideo: PageInterface = {
  name: 'PrimeVideo',
  domain: 'https://www.primevideo.com',
  languages: ['Many'],
  type: 'anime',
  minimumVersion: '0.13.0',
  urls: {
    match: ['*://*.primevideo.com/*'],
  },
  search: 'https://www.primevideo.com/search?phrase={searchtermPlus}',
  sync: {
    isSyncPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('detail').run(),
          $c.url().urlPart(4).boolean().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c
        .coalesce(
          $c
            .fn(
              $c
                .querySelector('h1[data-automation-id="title"]')
                .ifNotReturn()
                .text()
                .trim()
                .run(),
            )
            .run(),
          $c.fn($c.querySelector('h1').ifNotReturn().text().trim().run()).run(),
        )
        .run();
    },
    getIdentifier($c) {
      return $c.url().urlPart(4).run();
    },
    getOverviewUrl($c) {
      return $c.url().urlStrip().run();
    },
    getEpisode($c) {
      return $c
        .querySelector('li[data-testid="episode-list-item"] h3')
        .text()
        .regex('[0-9.]+')
        .number()
        .run();
    },
    getSeason($c) {
      return $c.this('overview.getSeason').run();
    },
    getImage($c) {
      return $c
        .querySelector('meta[property="og:image"]')
        .getAttribute('content')
        .ifNotReturn()
        .run();
    },
    uiInjection($c) {
      return $c.querySelector('h1').ifNotReturn().uiAfter().run();
    },
  },
  overview: {
    isOverviewPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('detail').run(),
          $c.url().urlPart(4).boolean().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c.this('sync.getTitle').run();
    },
    getIdentifier($c) {
      return $c.this('sync.getIdentifier').run();
    },
    uiInjection($c) {
      return $c.querySelector('h1').ifNotReturn().uiAfter().run();
    },
    getSeason($c) {
      return $c.exec(getSeason).run();
    },
    getImage($c) {
      return $c
        .querySelector('meta[property="og:image"]')
        .getAttribute('content')
        .ifNotReturn()
        .run();
    },
  },
  list: {
    elementsSelector($c) {
      return $c.querySelectorAll('li[data-testid="episode-list-item"]').run();
    },
    elementEp($c) {
      return $c.find('h3').text().regex('[0-9.]+').number().run();
    },
  },
  lifecycle: {
    setup($c) {
      return $c.addStyle(require('./style.less?raw').toString()).run();
    },
    ready($c) {
      return $c.detectURLChanges($c.trigger().run()).domReady().trigger().run();
    },
    listChange($c) {
      return $c
        .detectChanges(
          $c
            .querySelector('li[data-testid="episode-list-item"] h3')
            .ifNotReturn()
            .text()
            .run(),
          $c.trigger().run(),
        )
        .run();
    },
  },
};

// Season number from the season selector aria-label, e.g. "Season Selector. Season 1 is selected"
function getSeason($c: ChibiGenerator<unknown>) {
  return $c
    .querySelector('#av-droplist-av-atf-season-selector')
    .getAttribute('aria-label')
    .regex('Season (\\d+)', 1)
    .number();
}