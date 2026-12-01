import type { ChibiGenerator } from '../../../chibiScript/ChibiGenerator';
import { PageInterface } from '../../pageInterface';

// URL layout: https://aniworld.to/anime/{slug}/staffel-{n}/episode-{n}
// Movies live in "staffel-0" (labelled "Filme" on the site)
export const Aniworld: PageInterface = {
  name: 'Aniworld',
  type: 'anime',
  domain: 'https://aniworld.to',
  languages: ['German'],
  urls: {
    match: ['*://aniworld.to/*'],
  },
  search: 'https://aniworld.to/suche?term={searchterm}',
  sync: {
    isSyncPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('anime').run(),
          $c.url().urlPart(5).boolean().run(),
          $c.url().urlPart(6).ifNotReturn($c.boolean(false).run()).matches('^episode-\\d+').run(),
        )
        .run();
    },
    getTitle($c) {
      return $c
        .if(
          $c.exec(isMovie).run(),
          $c.this('overview.getTitle').concat(' ').concat($c.exec(getMovieTitle).run()).run(),
          $c.this('overview.getTitle').run(),
        )
        .run();
    },
    getIdentifier($c) {
      return $c
        .if(
          $c.exec(isMovie).run(),
          $c
            .url()
            .urlPart(4)
            .concat('?m=')
            .concat($c.exec(getMovieTitle).split(' ').join('-').string().toLowerCase().run())
            .run(),
          $c.this('overview.getIdentifier').run(),
        )
        .run();
    },
    getOverviewUrl($c) {
      return $c
        .url()
        .split('/')
        .slice(0, $c.if($c.exec(isMovie).run(), $c.number(5).run(), $c.number(6).run()).run())
        .join('/')
        .run();
    },
    getEpisode($c) {
      return $c.url().urlPart(6).split('-').at(1).number().run();
    },
    getSeason($c) {
      return $c.this('overview.getSeason').run();
    },
    getRuleSet($c) {
      return $c.exec(getRuleSet).run();
    },
    nextEpUrl($c) {
      return $c
        .querySelector('#episode-nav a.is-current')
        .ifNotReturn()
        .closest('li')
        .ifNotReturn()
        .next()
        .ifNotReturn()
        .find('a')
        .ifNotReturn()
        .getAttribute('href')
        .ifNotReturn()
        .urlAbsolute()
        .run();
    },
  },
  overview: {
    isOverviewPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('anime').run(),
          $c.url().urlPart(4).boolean().run(),
          $c.url().urlPart(6).boolean().not().run(),
          $c.querySelector('#season-nav').boolean().run(),
          $c.exec(isMovie).not().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c.querySelector('.breadcrumb .show-name a').ifNotReturn().text().trim().run();
    },
    getIdentifier($c) {
      return $c.url().urlPart(4).concat('?s=').concat($c.exec(getSeasonPart).run()).run();
    },
    getSeason($c) {
      return $c.exec(getSeason).run();
    },
    getRuleSet($c) {
      return $c.exec(getRuleSet).run();
    },
    getImage($c) {
      return $c
        .querySelector('.series-hero__poster img')
        .ifNotReturn()
        .getAttribute('data-src')
        .ifNotReturn()
        .urlAbsolute()
        .run();
    },
    uiInjection($c) {
      return $c.querySelector('#season-nav').ifNotReturn().uiBefore().run();
    },
  },
  list: {
    elementsSelector($c) {
      return $c.querySelectorAll('#episode-nav a[href*="/episode-"]').run();
    },
    elementUrl($c) {
      return $c.getAttribute('href').ifNotReturn().urlAbsolute().run();
    },
    elementEp($c) {
      return $c.getAttribute('href').ifNotReturn().regex('episode-(\\d+)$', 1).number().run();
    },
  },
  lifecycle: {
    setup($c) {
      return $c.addStyle(require('./style.less?raw').toString()).run();
    },
    ready($c) {
      return $c.domReady().trigger().run();
    },
  },
};

// "staffel-N" from the url, the bare series page shows the season highlighted in the season nav
function getSeasonPart($c: ChibiGenerator<unknown>) {
  return $c
    .coalesce(
      $c.fn($c.url().urlPart(5).ifNotReturn().run()).run(),
      $c
        .fn(
          $c
            .querySelector('#season-nav a.is-current')
            .ifNotReturn()
            .getAttribute('href')
            .ifNotReturn()
            .urlAbsolute()
            .urlPart(5)
            .run(),
        )
        .run(),
      $c.string('staffel-1').run(),
    )
    .string();
}

function isMovie($c: ChibiGenerator<unknown>) {
  return $c.exec(getSeasonPart).equals('staffel-0');
}

// English title of the movie, the german title is shown instead when available
function getMovieTitle($c: ChibiGenerator<unknown>) {
  return $c
    .coalesce(
      $c.fn($c.querySelector('.episode-title__alt').ifNotReturn().text().run()).run(),
      $c.fn($c.querySelector('.episode-title__main').ifNotReturn().text().run()).run(),
    )
    .string()
    .replaceRegex('\\[[A-Za-z\\0-9]+\\]', '', 'gm')
    .trim();
}

// Seasons are numbered like tvdb, movies keep the default
function getRuleSet($c: ChibiGenerator<unknown>) {
  return $c.exec(isMovie).not().ifNotReturn().ruleSet('tvdb');
}

function getSeason($c: ChibiGenerator<unknown>) {
  return $c
    .exec(isMovie)
    .not()
    .ifNotReturn()
    .exec(getSeasonPart)
    .regex('^staffel-(\\d+)', 1)
    .ifNotReturn()
    .number();
}
