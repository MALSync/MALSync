import { expect } from 'chai';
import * as Api from '../utils/apiStub';
import * as def from '../../../src/_provider/definitions';
import type { SingleAbstract } from '../../../src/_provider/singleAbstract';
import type { MigrationSearchItem } from '../../../src/_provider/Local/migrate';

Api.setGlobals();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Single: LocalSingle } = require('../../../src/_provider/Local/single') as typeof import('../../../src/_provider/Local/single');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getSingle } = require('../utils/singleStub') as typeof import('../utils/singleStub');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseLocalUrl,
  getInitialSearchQuery,
  getActiveOnlineTracker,
  identifierToDbKey,
  lookupSiteMapping,
  mergeMappingWithSearchResults,
  computeMergedProgress,
  savePageMapping,
  migrateLocalEntry,
} = require('../../../src/_provider/Local/migrate') as typeof import('../../../src/_provider/Local/migrate');

type MockOpts = {
  url: string;
  malUrl?: string | null;
  type: 'anime' | 'manga';
  onList?: boolean;
  status?: def.status;
  episode?: number;
  volume?: number;
  absoluteScore?: number;
  streamingUrl?: string;
  syncError?: Error | null;
  lastError?: unknown;
};

function mockSingle(opts: MockOpts) {
  let { onList = false, status = def.status.NoState, episode = 0, volume = 0, absoluteScore = 0, streamingUrl, lastError = null } = opts;
  const calls = { setStatus: [] as def.status[], setEpisode: [] as number[], setVolume: [] as number[], setAbsoluteScore: [] as number[], setStreamingUrl: [] as string[], sync: 0, delete: 0 };

  const s: any = {
    calls,
    getUrl: () => opts.url,
    getDisplayUrl: () => opts.url,
    getMalUrl: () => opts.malUrl ?? null,
    getMalId: () => Number((opts.malUrl ?? opts.url).match(/myanimelist\.net\/(?:anime|manga)\/(\d+)/)?.[1]) || null,
    getType: () => opts.type,
    getTitle: () => 'Title',
    isOnList: () => onList,
    getStatus: () => (onList ? status : def.status.NoState),
    setStatus: (v: def.status) => { calls.setStatus.push(v); status = Number(v); return s; },
    getEpisode: () => episode,
    setEpisode: (v: number) => { calls.setEpisode.push(v); episode = parseInt(`${v}`, 10); return s; },
    getVolume: () => volume,
    setVolume: (v: number) => { calls.setVolume.push(v); volume = v; return s; },
    getScore: () => (absoluteScore ? Math.max(1, Math.round(absoluteScore / 10)) : 0),
    getAbsoluteScore: () => absoluteScore,
    setAbsoluteScore: (v: number) => { calls.setAbsoluteScore.push(v); absoluteScore = Number(v) || 0; return s; },
    getStreamingUrl: () => streamingUrl,
    setStreamingUrl: (v: string) => { calls.setStreamingUrl.push(v); streamingUrl = v; return s; },
    getLastError: () => lastError,
    sync: async () => {
      calls.sync += 1;
      if (opts.syncError) { lastError = opts.syncError; throw opts.syncError; }
      onList = true;
    },
    delete: async () => { calls.delete += 1; onList = false; },
  };
  return s as SingleAbstract & { calls: typeof calls };
}

function setupStub(opts: { settings?: Record<string, any>; storage?: Record<string, any>; xhr?: (m: string, c: any) => Promise<any> } = {}) {
  const storage: Record<string, any> = { ...(opts.storage ?? {}) };
  const stub: any = Api.getStub({
    settings: { malTags: false, malContinue: false, malResume: false, usedPage: true, syncMode: 'MAL', syncModeSimkl: 'MAL', splitTracking: false, ...(opts.settings ?? {}) },
    storage,
  });
  stub.storage.remove = (k: string) => { delete storage[k]; return Promise.resolve(); };
  if (opts.xhr) stub.request.xhr = opts.xhr;
  Api.setStub(stub);
  return { storage };
}

const searchItem = (url: string, overrides: Partial<MigrationSearchItem> = {}): MigrationSearchItem => ({
  id: 1, name: 'Test', url, displayUrl: url, image: '', mediaType: 'TV', year: '2020', score: '8.0', ...overrides,
});

describe('Local to Tracker Migration', () => {
  let prev: Record<string, any>;

  beforeEach(() => {
    prev = { api: (global as any).api, con: (global as any).con, utils: (global as any).utils, btoa: (global as any).btoa };
    Api.setGlobals();
    (global as any).btoa = (input: string) => Buffer.from(input, 'binary').toString('base64');
    setupStub();
  });

  afterEach(() => {
    Object.entries(prev).forEach(([k, v]) => {
      if (v === undefined) delete (global as any)[k];
      else (global as any)[k] = v;
    });
  });

  describe('parseLocalUrl & getInitialSearchQuery', () => {
    it('parses anime/manga URLs, defaults missing title, handles malformed % and rejects invalid URLs', () => {
      expect(parseLocalUrl('local://crunchyroll/anime/ngnl/No%20Game%20No%20Life')).to.deep.equal({
        page: 'crunchyroll', type: 'anime', id: 'ngnl', title: 'No Game No Life',
      });
      expect(parseLocalUrl('local://MangaDex/manga/42/Spice%20%26%20Wolf')).to.deep.equal({
        page: 'MangaDex', type: 'manga', id: '42', title: 'Spice & Wolf',
      });
      expect(parseLocalUrl('local://crunchyroll/anime/ngnl')?.title).to.equal('Unknown');
      expect(parseLocalUrl('local://crunchyroll/anime/123/100%bad%E0%A4%A')?.title).to.be.a('string').and.not.be.empty;

      ['local://', 'local://crunchyroll/anime', 'local://crunchyroll/anime/', 'https://myanimelist.net/anime/1', ''].forEach(u => {
        expect(parseLocalUrl(u), u).to.equal(null);
      });
    });

    it('uses raw title without [L] prefix', async () => {
      setupStub({
        storage: {
          'local://crunchyroll/anime/ngnl': { name: 'No Game No Life', tags: '', sUrl: '', image: '', progress: 4, volumeprogress: 0, score: 8, status: def.status.Watching },
        },
      });
      const local = new LocalSingle('local://crunchyroll/anime/ngnl/No%20Game%20No%20Life');
      await local.update();
      expect(local.getTitle(false)).to.equal('[L] No Game No Life');
      expect(getInitialSearchQuery(local)).to.equal('No Game No Life');
    });
  });

  describe('getActiveOnlineTracker', () => {
    it('resolves primary, secondary (SIMKL/MANGABAKA/splitTracking), and rejects LOCAL/unknown', () => {
      setupStub({ settings: { syncMode: 'ANILIST' } });
      expect(getActiveOnlineTracker('manga')).to.deep.equal({ syncMode: 'ANILIST', title: 'AniList' });

      setupStub({ settings: { syncMode: 'SIMKL', syncModeSimkl: 'ANILIST' } });
      expect(getActiveOnlineTracker('anime')?.syncMode).to.equal('SIMKL');
      expect(getActiveOnlineTracker('manga')?.syncMode).to.equal('ANILIST');

      setupStub({ settings: { syncMode: 'MANGABAKA', syncModeSimkl: 'MAL' } });
      expect(getActiveOnlineTracker('manga')?.syncMode).to.equal('MANGABAKA');
      expect(getActiveOnlineTracker('anime')?.syncMode).to.equal('MAL');

      setupStub({ settings: { syncMode: 'MAL', syncModeSimkl: 'KITSU', splitTracking: true } });
      expect(getActiveOnlineTracker('manga')?.syncMode).to.equal('KITSU');

      setupStub({ settings: { syncMode: 'LOCAL' } });
      expect(getActiveOnlineTracker('anime')).to.equal(null);

      setupStub({ settings: { syncMode: 'UNKNOWN_PROVIDER' } });
      expect(getActiveOnlineTracker('anime')).to.equal(null);
    });
  });

  describe('lookupSiteMapping & mergeMappingWithSearchResults', () => {
    it('encodes DB keys and prefers valid cached mapping over network lookup', async () => {
      expect(identifierToDbKey('Crunchyroll', 'Dr.Stone#ep1')).to.equal('dr%2Estone');
      expect(identifierToDbKey('MangaFire', 'One.Piece#ch1')).to.equal('one.piece');
      expect(identifierToDbKey('MangaDex', 'Dr.Stone#ch2')).to.equal('dr%2Estone');

      let xhrCalls = 0;
      setupStub({
        storage: { 'crunchyroll/ngnl/Search': { url: 'https://myanimelist.net/anime/19815', offset: 0, provider: 'user' } },
        xhr: async () => { xhrCalls += 1; return { status: 404, responseText: '' }; },
      });
      expect(await lookupSiteMapping('crunchyroll', 'anime', 'ngnl', 'MAL')).to.deep.equal({
        url: 'https://myanimelist.net/anime/19815', source: 'cache',
      });
      expect(xhrCalls).to.equal(0);
    });

    it('falls through past local/mismatched cache to api.malsync.moe with aliases, aniUrl rules, and error safety', async () => {
      const urls: string[] = [];
      let resp: any = { status: 200, responseText: JSON.stringify({ malUrl: 'https://myanimelist.net/manga/2/Berserk' }) };
      setupStub({
        storage: {
          'MangaHere/berserk.1/Search': { url: '', offset: 0, provider: 'local' },
          'MangaHere/wrong-type/Search': { url: 'https://myanimelist.net/anime/1', offset: 0, provider: 'user' },
        },
        xhr: async (_m, c) => { urls.push(String(c)); return resp; },
      });

      expect(await lookupSiteMapping('MangaHere', 'manga', 'berserk.1#ch5', 'MAL')).to.deep.equal({
        url: 'https://myanimelist.net/manga/2/Berserk', source: 'malsync',
      });
      expect(urls[0]).to.include('https://api.malsync.moe/page/MangaFox/');
      expect(await lookupSiteMapping('MangaHere', 'manga', 'wrong-type', 'MAL')).to.not.equal(null);

      // aniUrl fallback only for ANILIST / MANGABAKA / ANIMEOSHI and matching type
      resp = { status: 200, responseText: JSON.stringify({ aniUrl: 'https://anilist.co/manga/30002' }) };
      expect(await lookupSiteMapping('MangaDex', 'manga', 'b2', 'ANILIST')?.then(r => r?.url)).to.not.equal(undefined);
      expect(await lookupSiteMapping('MangaDex', 'manga', 'b2', 'ANILIST')).to.deep.equal({ url: 'https://anilist.co/manga/30002', source: 'malsync' });
      expect(await lookupSiteMapping('MangaDex', 'manga', 'b2', 'MANGABAKA')).to.deep.equal({ url: 'https://anilist.co/manga/30002', source: 'malsync' });
      expect(await lookupSiteMapping('MangaDex', 'manga', 'b2', 'MAL')).to.equal(null);
      expect(await lookupSiteMapping('MangaDex', 'anime', 'b2', 'ANILIST')).to.equal(null);

      // Graceful null on HTTP 400 or network error
      resp = { status: 400, responseText: '{"error":"not found"}' };
      expect(await lookupSiteMapping('MangaDex', 'manga', 'missing', 'MAL')).to.equal(null);
      setupStub({ xhr: async () => { throw new Error('offline'); } });
      expect(await lookupSiteMapping('MangaDex', 'manga', 'offline', 'MAL')).to.equal(null);
    });

    it('promotes matching search result without duplication or prepends when absent', () => {
      const a = searchItem('https://anilist.co/anime/10');
      const b = searchItem('https://anilist.co/anime/20');
      const mappingMatch = searchItem('https://myanimelist.net/anime/20', { displayUrl: 'https://anilist.co/anime/20', fromMapping: true });

      const promoted = mergeMappingWithSearchResults(mappingMatch, [a, b]);
      expect(promoted.map(x => x.url)).to.deep.equal([b.url, a.url]);
      expect(promoted[0].fromMapping).to.equal(true);

      const distinct = searchItem('https://anilist.co/anime/99', { fromMapping: true });
      const prepended = mergeMappingWithSearchResults(distinct, [a, b]);
      expect(prepended.map(x => x.url)).to.deep.equal([distinct.url, a.url, b.url]);
    });
  });

  describe('Conflict modes, field transfer & real provider score normalization', () => {
    it('computes overwrite and keepHigher merges cleanly across status, episode, volume, score, and streamingUrl', () => {
      const local = { status: def.status.Watching, episode: 12, volume: 3, absoluteScore: 80, streamingUrl: 'https://local.site/1' };
      const remote = { status: def.status.Onhold, episode: 20, volume: 1, absoluteScore: 60, streamingUrl: 'https://remote.site/1', isOnList: true };

      expect(computeMergedProgress(local, remote, 'manga', 'overwrite')).to.deep.equal({
        status: def.status.Watching, episode: 12, volume: 3, absoluteScore: 80, streamingUrl: 'https://local.site/1',
      });

      expect(computeMergedProgress(local, remote, 'manga', 'keepHigher')).to.deep.equal({
        status: def.status.Onhold, episode: 20, volume: 3, absoluteScore: 60, streamingUrl: 'https://remote.site/1',
      });

      // Completed / Rewatching / active-over-PTW / local fallback when remote score or streamingUrl is empty
      expect(computeMergedProgress(
        { status: def.status.Completed, episode: 12, volume: 0, absoluteScore: 90, streamingUrl: 'https://l' },
        { status: def.status.Watching, episode: 10, volume: 0, absoluteScore: 0, isOnList: true },
        'anime',
        'keepHigher',
      )).to.deep.equal({ status: def.status.Completed, episode: 12, volume: 0, absoluteScore: 90, streamingUrl: 'https://l' });

      expect(computeMergedProgress(
        { status: def.status.Watching, episode: 5, volume: 0, absoluteScore: 0 },
        { status: def.status.Rewatching, episode: 2, volume: 0, absoluteScore: 0, isOnList: true },
        'anime',
        'keepHigher',
      ).status).to.equal(def.status.Rewatching);

      expect(computeMergedProgress(
        { status: def.status.Watching, episode: 3, volume: 0, absoluteScore: 0 },
        { status: def.status.PlanToWatch, episode: 0, volume: 0, absoluteScore: 0, isOnList: true },
        'anime',
        'keepHigher',
      ).status).to.equal(def.status.Watching);
    });

    it('skips setVolume for anime, sets volume for manga, and normalizes scores across real AniList/Kitsu/MAL singles', async () => {
      const localAnime = mockSingle({ url: 'local://cr/anime/a1/Show', type: 'anime', onList: true, status: def.status.Watching, episode: 9, absoluteScore: 80, streamingUrl: 'https://cr/a1' });
      const remoteAnime = mockSingle({ url: 'https://myanimelist.net/anime/101', malUrl: 'https://myanimelist.net/anime/101', type: 'anime' });
      await migrateLocalEntry({ localSingle: localAnime, remoteSingle: remoteAnime, strategy: 'overwrite', deleteLocal: false });
      expect(remoteAnime.calls.setVolume).to.deep.equal([]);
      expect(remoteAnime.calls.setEpisode).to.deep.equal([9]);
      expect(remoteAnime.calls.setStreamingUrl).to.deep.equal(['https://cr/a1']);

      const localManga = mockSingle({ url: 'local://md/manga/m1/Read', type: 'manga', onList: true, status: def.status.Watching, episode: 45, volume: 6, absoluteScore: 70 });
      const remoteManga = mockSingle({ url: 'https://myanimelist.net/manga/202', malUrl: 'https://myanimelist.net/manga/202', type: 'manga' });
      await migrateLocalEntry({ localSingle: localManga, remoteSingle: remoteManga, strategy: 'overwrite', deleteLocal: false });
      expect(remoteManga.calls.setVolume).to.deep.equal([6]);

      // Real LocalSingle (10-pt score 8 -> 80, and 0 -> 0) into real AniList, Kitsu, and MAL singles
      setupStub({
        storage: {
          'local://cr/anime/s8': { name: 'Eight', tags: '', sUrl: '', image: '', progress: 12, volumeprogress: 0, score: 8, status: def.status.Completed },
          'local://cr/anime/s0': { name: 'Zero', tags: '', sUrl: '', image: '', progress: 3, volumeprogress: 0, score: 0, status: def.status.Watching },
        },
      });
      const local8 = new LocalSingle('local://cr/anime/s8/Eight');
      await local8.update();

      const prepReal = (name: string) => {
        const s = getSingle(name);
        s._onList = false;
        s.options = { u: '', c: null, r: null, p: '' };
        s._sync = async () => {};
        s.emitUpdate = () => {};
        return s;
      };

      const ani = prepReal('Anilist');
      await migrateLocalEntry({ localSingle: local8, remoteSingle: ani, strategy: 'overwrite', deleteLocal: false });
      expect(ani.getAbsoluteScore()).to.equal(80);

      const kitsu = prepReal('Kitsu');
      await migrateLocalEntry({ localSingle: local8, remoteSingle: kitsu, strategy: 'overwrite', deleteLocal: false });
      expect(kitsu.getAbsoluteScore()).to.equal(80);
      expect(kitsu._getTwentyScore()).to.equal(16);

      const mal = prepReal('myanimelist');
      mal.type = 'anime';
      mal.animeInfo.my_list_status.num_watched_episodes = 0;
      mal.animeInfo.my_list_status.is_rewatching = false;
      await migrateLocalEntry({ localSingle: local8, remoteSingle: mal, strategy: 'overwrite', deleteLocal: false });
      expect(mal.getScore()).to.equal(8);

      // Overwrite with 0 clears existing remote score
      const local0 = new LocalSingle('local://cr/anime/s0/Zero');
      await local0.update();
      mal._onList = true;
      await migrateLocalEntry({ localSingle: local0, remoteSingle: mal, strategy: 'overwrite', deleteLocal: false });
      expect(mal.getScore()).to.equal(0);
    });

    it('linkOnly skips remote mutations and sync(), updates mapping, and respects deleteLocal', async () => {
      const { storage } = setupStub();
      const local = mockSingle({ url: 'local://cr/anime/link1/Show', type: 'anime', onList: true, status: def.status.Watching, episode: 11, absoluteScore: 90 });
      const remote = mockSingle({ url: 'https://myanimelist.net/anime/555', malUrl: 'https://myanimelist.net/anime/555', type: 'anime', onList: true, status: def.status.PlanToWatch });

      const res = await migrateLocalEntry({ localSingle: local, remoteSingle: remote, strategy: 'linkOnly', deleteLocal: true });
      expect(res).to.deep.include({ synced: false, mappingUpdated: true, localDeleted: true });
      expect(remote.calls.sync).to.equal(0);
      expect(remote.calls.setStatus).to.deep.equal([]);
      expect(remote.calls.setEpisode).to.deep.equal([]);
      expect(local.calls.delete).to.equal(1);
      expect(storage['cr/link1/Search'].url).to.equal('https://myanimelist.net/anime/555');
    });
  });

  describe('Failure safety & page mapping cache update', () => {
    it('never deletes local entry or writes mapping when remote sync() throws or sets lastError', async () => {
      const { storage } = setupStub();
      const local = mockSingle({ url: 'local://cr/anime/fail1/Show', type: 'anime', onList: true, status: def.status.Watching, episode: 5 });
      const throwingRemote = mockSingle({ url: 'https://myanimelist.net/anime/99', type: 'anime', syncError: new Error('API 500') });

      let threw = false;
      try {
        await migrateLocalEntry({ localSingle: local, remoteSingle: throwingRemote, strategy: 'overwrite', deleteLocal: true });
      } catch { threw = true; }
      expect(threw).to.equal(true);
      expect(local.calls.delete).to.equal(0);
      expect(storage['cr/fail1/Search']).to.equal(undefined);

      const errRemote = mockSingle({ url: 'https://myanimelist.net/anime/99', type: 'anime', lastError: new Error('Soft error') });
      let threwSoft = false;
      try {
        await migrateLocalEntry({ localSingle: local, remoteSingle: errRemote, strategy: 'overwrite', deleteLocal: true });
      } catch { threwSoft = true; }
      expect(threwSoft).to.equal(true);
      expect(local.calls.delete).to.equal(0);
    });

    it('preserves existing offset, prefers MAL URL, deletes local only when deleteLocal is true, and skips empty page/id', async () => {
      const { storage } = setupStub({
        storage: { 'cr/ep1/Search': { url: '', offset: 12, provider: 'local' } },
      });
      const local = mockSingle({ url: 'local://cr/anime/ep1/Show', type: 'anime', onList: true, status: def.status.Watching, episode: 6 });
      const remote = mockSingle({ url: 'https://anilist.co/anime/21', malUrl: 'https://myanimelist.net/anime/21', type: 'anime' });

      const keepRes = await migrateLocalEntry({ localSingle: local, remoteSingle: remote, strategy: 'overwrite', deleteLocal: false });
      expect(keepRes).to.deep.include({ synced: true, mappingUpdated: true, localDeleted: false });
      expect(local.calls.delete).to.equal(0);
      expect(storage['cr/ep1/Search']).to.deep.equal({
        id: 21, url: 'https://myanimelist.net/anime/21', offset: 12, provider: 'user', similarity: { same: true, value: 1 },
      });

      const delRes = await migrateLocalEntry({ localSingle: local, remoteSingle: remote, strategy: 'overwrite', deleteLocal: true });
      expect(delRes.localDeleted).to.equal(true);
      expect(local.calls.delete).to.equal(1);

      expect(await savePageMapping('', 'id', 'https://myanimelist.net/anime/1')).to.equal(false);
      expect(await savePageMapping('cr', '', 'https://myanimelist.net/anime/1')).to.equal(false);
    });
  });
});
