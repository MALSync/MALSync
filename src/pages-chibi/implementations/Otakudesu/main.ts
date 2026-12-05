import { PageInterface } from '../../pageInterface';

export const Otakudesu: PageInterface = {
  name: 'Otakudesu',
  domain: 'https://otakudesu.blog',
  languages: ['Indonesian'],
  type: 'anime',
  urls: {
    match: ['*://*.otakudesu.blog/*'],
    player: {
      desustream: ['*://*.desustream.net/*'],
      odvidhide: ['*://*.odvidhide.com/*'],
    },
  },
  search: 'https://otakudesu.blog/?s={searchtermPlus}&post_type=anime',
  sync: {
    isSyncPage($c) {
      return $c
        .and(
          $c.url().urlPart(3).equals('episode').run(),
          $c.url().urlPart(4).boolean().run(),
          $c.querySelector('h1.posttl').boolean().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c
        .coalesce(
          $c
            .fn(
              $c
                .querySelector('.alert a[href*="/anime/"] b')
                .ifNotReturn()
                .text()
                .trim()
                .ifNotReturn()
                .run(),
            )
            .run(),
          $c
            .fn(
              $c
                .querySelector('h1.posttl')
                .ifNotReturn()
                .text()
                .replaceRegex('\\s+Episode\\s+\\d+.*$', '')
                .replaceRegex('\\s*(Subtitle Indonesia|Sub Indo).*$', '')
                .trim()
                .run(),
            )
            .run(),
        )
        .run();
    },
    getIdentifier($c) {
      return $c.this('sync.getOverviewUrl').this('overview.getIdentifier').run();
    },
    getOverviewUrl($c) {
      return $c
        .querySelector('.flir a[href*="/anime/"]')
        .ifNotReturn()
        .getAttribute('href')
        .ifNotReturn()
        .urlAbsolute()
        .run();
    },
    getEpisode($c) {
      return $c
        .url()
        .urlPart(4)
        .setVariable('epSlug')
        .matches('(?:episode|eps?)-(\\d+)', 'i')
        .ifNotReturn($c.number(1).run())
        .getVariable('epSlug')
        .string()
        .regex('(?:episode|eps?)-(\\d+)', 1, 'i')
        .number()
        .run();
    },
    nextEpUrl($c) {
      return $c
        .querySelector('.flir a[title="Episode Selanjutnya"]')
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
          $c.querySelector('.fotoanime').boolean().run(),
        )
        .run();
    },
    getTitle($c) {
      return $c
        .coalesce(
          $c
            .fn(
              $c
                .querySelector('.infozingle p:first-child')
                .ifNotReturn()
                .text()
                .replaceRegex('^\\s*Judul\\s*:\\s*', '')
                .trim()
                .ifNotReturn()
                .run(),
            )
            .run(),
          $c
            .fn(
              $c
                .querySelector('.jdlrx h1')
                .ifNotReturn()
                .text()
                .replaceRegex('\\s*\\(Episode.*?\\)', '')
                .replaceRegex('\\s*(Subtitle Indonesia|Sub Indo).*$', '')
                .trim()
                .run(),
            )
            .run(),
        )
        .run();
    },
    getIdentifier($c) {
      return $c.url().urlPart(4).trim().run();
    },
    getImage($c) {
      return $c
        .querySelector('.fotoanime img')
        .ifNotReturn()
        .getAttribute('src')
        .ifNotReturn()
        .urlAbsolute()
        .run();
    },
    uiInjection($c) {
      return $c.querySelector('.jdlrx').uiAfter().run();
    },
  },
  list: {
    elementsSelector($c) {
      return $c.querySelectorAll('.episodelist ul li a[href*="/episode/"]').run();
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
      return $c.domReady().trigger().run();
    },
  },
};
