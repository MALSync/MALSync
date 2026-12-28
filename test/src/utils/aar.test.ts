import { strict as assert } from 'assert';
import { AarClient, aarSeed } from '../../../src/utils/aar';

describe('Optional AAR discovery', function () {
  const anime = {
    work_id: 'v2:main:1',
    type: 'anime',
    title: 'A title',
    mal_id: 1,
    release_year: 2000,
  };
  function client(data: any, status = 200) {
    const requests: { url: string; options: RequestInit }[] = [];
    const instance = new AarClient('test-only-key', (async (url, options) => {
      requests.push({ url: String(url), options: options! });
      return { ok: status >= 200 && status < 300, status, json: async () => data } as Response;
    }) as typeof fetch);
    return { instance, requests };
  }

  it('preserves the global receiver required by browser fetch', async function () {
    const fetcher = async function (this: unknown) {
      assert.equal(this, globalThis);
      return { ok: true, status: 200, json: async () => ({ results: [anime] }) } as Response;
    };
    const instance = new AarClient('test-only-key', fetcher as typeof fetch);
    assert.equal((await instance.search('story', 'anime')).length, 1);
  });

  it('makes no network calls during construction', function () {
    const { requests } = client({});
    assert.equal(requests.length, 0);
  });

  it('sends an authenticated SFW search and builds safe native links', async function () {
    const { instance, requests } = client({ results: [anime] });
    const result = await instance.search('  time travel  ', 'anime');
    assert.equal(result[0].url, 'https://myanimelist.net/anime/1');
    const { url, options } = requests[0];
    assert.equal(url, 'https://api.aarecords.tech/v2/search');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal((options.headers as any)['x-api-key'], 'test-only-key');
    assert.ok(!url.includes('test-only-key'));
    const body = JSON.parse(options.body as string);
    assert.equal(body.question, 'time travel');
    assert.equal(body.catalog, 'all_sfw');
    assert.deepEqual(body.scope, { types: ['anime'], adult: false });
    assert.deepEqual(body.required_ids, ['mal']);
  });

  it('rejects invalid descriptions before sending', async function () {
    const { instance, requests } = client({});
    await assert.rejects(instance.search(' ', 'anime'));
    await assert.rejects(instance.search('x'.repeat(2001), 'anime'));
    assert.equal(requests.length, 0);
  });

  it('rejects an empty key before sending', async function () {
    let called = false;
    const instance = new AarClient(' ', (async () => {
      called = true;
    }) as any);
    await assert.rejects(instance.search('story', 'anime'), /API key/);
    assert.equal(called, false);
  });

  it('omits malformed, duplicate, wrong-type and unmapped results', async function () {
    const { instance } = client({
      results: [
        null,
        {},
        anime,
        anime,
        { ...anime, mal_id: -1 },
        { ...anime, mal_id: 2, type: 'manga' },
        { ...anime, mal_id: 3, title: '' },
        { ...anime, mal_id: null },
      ],
    });
    assert.equal((await instance.search('story', 'anime')).length, 1);
  });

  it('uses manga URLs for manga-family results', async function () {
    const { instance, requests } = client({ results: [{ ...anime, type: 'manhwa' }] });
    assert.equal(
      (await instance.search('story', 'manga'))[0].url,
      'https://myanimelist.net/manga/1',
    );
    assert.ok(JSON.parse(requests[0].options.body as string).scope.types.includes('manhwa'));
  });

  it('keeps overlapping MAL anime and manga IDs distinct', function () {
    assert.deepEqual(aarSeed('https://myanimelist.net/manga/2/Berserk'), {
      id: 'mal_manga:2',
      type: 'manga',
    });
    assert.deepEqual(aarSeed('https://myanimelist.net/anime/2'), { id: 'mal:2', type: 'anime' });
  });

  it('rejects unsafe seed URLs', function () {
    for (const url of [
      'http://myanimelist.net/anime/1',
      'https://myanimelist.net.evil.test/anime/1',
      'https://evil.test/anime/1',
      'https://myanimelist.net/anime/0',
      'not a url',
    ]) {
      assert.throws(() => aarSeed(url));
    }
  });

  it('resolves a manga seed then submits its canonical work ID', async function () {
    const calls: { url: string; options: RequestInit }[] = [];
    const times: number[] = [];
    const instance = new AarClient('test-only-key', (async (url, options) => {
      times.push(Date.now());
      calls.push({ url: String(url), options: options! });
      const data =
        calls.length === 1
          ? {
              resolved_work_id: 'v2:main:30447',
              matches: [{ work_id: 'v2:main:30447', type: 'manga' }],
            }
          : { recommendations: [{ ...anime, type: 'manga' }] };
      return { ok: true, status: 200, json: async () => data } as Response;
    }) as typeof fetch);
    await instance.recommend('https://myanimelist.net/manga/2/Berserk');
    assert.ok(calls[0].url.endsWith('/resolve?name=mal_manga%3A2'));
    const body = JSON.parse(calls[1].options.body as string);
    assert.deepEqual(body.seed_work_ids, ['v2:main:30447']);
    assert.equal(body.exclude_same_franchise, true);
    assert.equal(body.include_adult, false);
    assert.ok(times[1] - times[0] >= 1000);
  });

  it('does not spend a recommendation query on an unresolved seed', async function () {
    const { instance, requests } = client({ resolved_work_id: null, matches: [] });
    await assert.rejects(instance.recommend('https://myanimelist.net/anime/1'), /not available/);
    assert.equal(requests.length, 1);
  });

  for (const status of [401, 403, 402, 429, 500]) {
    it(`reports HTTP ${status} without reflecting response content or retrying`, async function () {
      const { instance, requests } = client({ detail: 'test-only-key secret response' }, status);
      await assert.rejects(instance.search('story', 'anime'), error => {
        assert.ok(!String(error).includes('test-only-key'));
        return true;
      });
      assert.equal(requests.length, 1);
    });
  }

  it('rejects an invalid response', async function () {
    const { instance } = client({ results: 'unexpected' });
    await assert.rejects(instance.search('story', 'anime'), /unexpected response/);
  });

  it('paces from response completion, including a slow response body', async function () {
    let completed = 0;
    let secondStarted = 0;
    let calls = 0;
    const instance = new AarClient('test-only-key', (async () => {
      calls += 1;
      if (calls === 2) secondStarted = Date.now();
      return {
        ok: true,
        status: 200,
        json: async () => {
          if (calls === 1)
            await new Promise<void>(resolve => {
              setTimeout(resolve, 150);
            });
          completed = calls === 1 ? Date.now() : completed;
          return { results: [] };
        },
      } as Response;
    }) as typeof fetch);
    await instance.search('first', 'anime');
    await instance.search('second', 'anime');
    assert.ok(secondStarted - completed >= 1000);
  });

  it('does not send a pre-cancelled request', async function () {
    const source = new AbortController();
    source.abort();
    const { instance, requests } = client({ results: [] });
    await assert.rejects(instance.search('story', 'anime', source.signal), /cancelled/);
    assert.equal(requests.length, 0);
  });

  it('cancels an active request', async function () {
    const source = new AbortController();
    const instance = new AarClient(
      'test-only-key',
      ((_url, options) =>
        new Promise((_resolve, reject) => {
          options!.signal!.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        })) as typeof fetch,
    );
    const request = instance.search('story', 'anime', source.signal);
    source.abort();
    await assert.rejects(request, /cancelled or timed out/);
  });
});
