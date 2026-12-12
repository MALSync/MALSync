/* cspell:ignore Autenticated listby chibiPages malsync MANGABAKA ANIMEOSHI ANILIST */
/* cspell:ignore MangaHere MangaFox WeebCentral Weebcentral mangaNato MangaNato MangaFire Crunchyroll */
import * as definitions from '../definitions';
import { NotAutenticatedError } from '../Errors';
import { getProviderOption, getSyncMode, SyncTypes } from '../helper';
import { getListbyType } from '../listFactory';
import { search } from '../searchFactory';
import { SingleAbstract } from '../singleAbstract';
import { getSingle } from '../singleFactory';
import { urlToSlug } from '../../utils/slugs';

export type ConflictStrategy = 'overwrite' | 'keepHigher' | 'linkOnly';

export interface MigrationSearchItem {
  id: number | string;
  name: string;
  url: string;
  displayUrl: string;
  malUrl?: () => Promise<string | null>;
  image: string;
  mediaType: string;
  year: string;
  score: string;
  totalEp?: number;
  fromMapping?: boolean;
  list?: { status: definitions.status; score: definitions.score; episode: number };
}

export interface ProgressFields {
  status: definitions.status;
  episode: number;
  volume: number;
  absoluteScore: definitions.score100;
  streamingUrl?: string;
}

export interface EntryProgressSnapshot extends ProgressFields {
  displayScore: string;
}

export interface InspectedRemoteEntry {
  single: SingleAbstract;
  url: string;
  displayUrl: string;
  malUrl: string | null;
  title: string;
  image: string;
  type: 'anime' | 'manga';
  isOnList: boolean;
  totalEpisodes: number;
  totalVolumes: number;
  remoteSnapshot: EntryProgressSnapshot;
}

export interface MigrationOptions {
  localSingle: SingleAbstract;
  remoteSingle: SingleAbstract;
  strategy: ConflictStrategy;
  deleteLocal: boolean;
  mappingUrl?: string | null;
}

const PAGE_DATABASE_ALIASES = new Map<string, string>([
  ['MangaHere', 'MangaFox'],
  ['WeebCentral', 'Weebcentral'],
  ['mangaNato', 'MangaNato'],
]);

const ACTIVE_STATUSES = new Set([
  definitions.status.Watching,
  definitions.status.Onhold,
  definitions.status.Dropped,
]);
const PLANNED_STATUSES = new Set([definitions.status.PlanToWatch, definitions.status.Considering]);

function urlsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a.replace(/\/+$/, '').toLowerCase() === b.replace(/\/+$/, '').toLowerCase()) return true;
  const slugA = urlToSlug(a).path;
  const slugB = urlToSlug(b).path;
  return Boolean(
    slugA &&
    slugB &&
    slugA.provider === slugB.provider &&
    slugA.type === slugB.type &&
    slugA.id.toLowerCase() === slugB.id.toLowerCase(),
  );
}

export function parseLocalUrl(url: string) {
  if (!url || !/^local:\/\//i.test(url)) return null;
  const page = utils.urlPart(url, 2);
  const type: 'anime' | 'manga' = utils.urlPart(url, 3) === 'anime' ? 'anime' : 'manga';
  const id = utils.urlPart(url, 4);
  if (!page || !id) return null;

  const rawTitle = utils.urlPart(url, 5);
  let title = 'Unknown';
  if (rawTitle) {
    try {
      title = decodeURIComponent(rawTitle) || 'Unknown';
    } catch {
      title = rawTitle;
    }
  }
  return { page, type, id, title };
}

export function getInitialSearchQuery(localSingle: SingleAbstract): string {
  const raw = (localSingle.getTitle(true) || '').trim();
  if (raw && raw !== 'Unknown') return raw;
  const parsed = parseLocalUrl(localSingle.getUrl());
  return parsed && parsed.title !== 'Unknown' ? parsed.title : '';
}

export function getActiveOnlineTracker(type: 'anime' | 'manga') {
  let syncMode: SyncTypes;
  try {
    syncMode = getSyncMode(type);
  } catch {
    return null;
  }
  if (!syncMode || String(syncMode).toUpperCase() === 'LOCAL') return null;
  const option = getProviderOption(syncMode);
  if (!option || !option[type]) return null;
  return { syncMode, title: option.title };
}

export async function checkTrackerAuth(type: 'anime' | 'manga', syncMode?: SyncTypes) {
  const mode = syncMode || getActiveOnlineTracker(type)?.syncMode;
  if (!mode) throw new Error('No online tracker configured');
  const listObj = getListbyType(mode);
  const trackerName = listObj.name || getProviderOption(mode)?.title || mode;
  try {
    await listObj.getUserObject();
    return {
      authenticated: true,
      authenticationUrl: listObj.authenticationUrl,
      trackerName,
      syncMode: mode,
    };
  } catch (error) {
    if (error instanceof NotAutenticatedError) {
      return {
        authenticated: false,
        authenticationUrl: listObj.authenticationUrl,
        trackerName,
        syncMode: mode,
      };
    }
    throw error;
  }
}

export function identifierToDbKey(databaseName: string, identifier: string): string {
  const [base] = identifier.toLowerCase().split('#');
  if (databaseName === 'Crunchyroll') return encodeURIComponent(base).replace(/\./g, '%2E');
  if (databaseName === 'MangaFire') return encodeURIComponent(base);
  return base.replace(/\./g, '%2E');
}

async function resolveDatabaseName(page: string): Promise<string> {
  try {
    const data = (await api.storage.get(`chibiPages/${api.storage.version()}`)) as
      { chibiPages?: Record<string, { name?: string; database?: unknown }> } | undefined;
    const entry = Object.values(data?.chibiPages || {}).find(
      el => el?.name === page && typeof el.database === 'string' && el.database.length > 0,
    );
    if (typeof entry?.database === 'string') return entry.database;
  } catch {
    // Fallback to static aliases when chibiPages cache or version() is unavailable
  }
  return PAGE_DATABASE_ALIASES.get(page) || page;
}

export async function lookupSiteMapping(
  page: string,
  type: 'anime' | 'manga',
  id: string,
  syncMode: SyncTypes,
): Promise<{ url: string; source: 'cache' | 'malsync' } | null> {
  if (!page || !id) return null;

  try {
    const cached = (await api.storage.get(`${page}/${id}/Search`)) as { url?: unknown } | undefined;
    if (typeof cached?.url === 'string' && cached.url && !/^local:\/\//i.test(cached.url)) {
      if (urlToSlug(cached.url).path?.type === type) {
        return { url: cached.url, source: 'cache' };
      }
    }
  } catch {
    // Ignore storage read errors and fall through to MALSync DB lookup
  }

  try {
    const dbPl = await resolveDatabaseName(page);
    const dbKey = encodeURIComponent(identifierToDbKey(dbPl, id)).toLowerCase();
    const response = await api.request.xhr(
      'GET',
      `https://api.malsync.moe/page/${encodeURIComponent(dbPl)}/${dbKey}`,
    );
    if (response.status !== 200) return null;

    const res = JSON.parse(response.responseText) as { malUrl?: string; aniUrl?: string };
    const pageUrl =
      res.malUrl ||
      (res.aniUrl && ['ANILIST', 'MANGABAKA', 'ANIMEOSHI'].includes(syncMode)
        ? res.aniUrl
        : undefined);
    if (pageUrl && urlToSlug(pageUrl).path?.type === type) {
      return { url: pageUrl, source: 'malsync' };
    }
  } catch {
    // Offline or invalid response — fall back silently to title search
  }

  return null;
}

export async function resolveMappingSearchItem(
  match: { url: string; source: 'cache' | 'malsync' },
  type: 'anime' | 'manga',
): Promise<MigrationSearchItem | null> {
  let single: SingleAbstract;
  try {
    single = getSingle(match.url);
    await single.update();
  } catch (error) {
    if (error instanceof NotAutenticatedError) throw error;
    return null;
  }
  if (single.getType() !== type) return null;

  const url = single.getUrl();
  return {
    id: single.getPageId() as number | string,
    name: single.getTitle(),
    url,
    displayUrl: single.getDisplayUrl() || url,
    malUrl: () => Promise.resolve(single.getMalUrl()),
    image: single.getImage(),
    mediaType: type,
    year: '',
    score: '',
    totalEp: single.getTotalEpisodes() || undefined,
    fromMapping: true,
    list: single.isOnList()
      ? {
          status: single.getStatus(),
          score: single.getScore(),
          episode: Number(single.getEpisode()) || 0,
        }
      : undefined,
  };
}

export async function searchActiveTracker(
  query: string,
  type: 'anime' | 'manga',
  syncMode?: SyncTypes,
): Promise<MigrationSearchItem[]> {
  const trimmed = query.trim();
  const mode = syncMode || getActiveOnlineTracker(type)?.syncMode;
  if (!trimmed || !mode) return [];

  const results = await search(trimmed, type, {}, false, mode);
  const canQueryDb = typeof api?.request?.database === 'function';

  return Promise.all(
    results.map(async el => {
      let list = el.list;
      if (!list && canQueryDb) {
        const dbEntry = (await api.request
          .database('entry', { id: el.id, type })
          .catch(() => null)) as {
          status: definitions.status;
          score: definitions.score;
          watchedEp: number;
        } | null;
        if (dbEntry) {
          list = { status: dbEntry.status, score: dbEntry.score, episode: dbEntry.watchedEp };
        }
      }
      return {
        id: el.id,
        name: el.name,
        url: el.url,
        displayUrl: el.url,
        malUrl: el.malUrl ? () => Promise.resolve(el.malUrl()) : undefined,
        image: el.image || '',
        mediaType: el.media_type || '',
        year: el.year !== undefined && el.year !== null ? String(el.year) : '',
        score: el.score !== undefined && el.score !== null ? String(el.score) : '',
        totalEp: el.totalEp || undefined,
        list,
      };
    }),
  );
}

export function mergeMappingWithSearchResults(
  mappingItem: MigrationSearchItem | null,
  searchItems: MigrationSearchItem[],
): MigrationSearchItem[] {
  if (!mappingItem) return searchItems;
  const idx = searchItems.findIndex(
    item => urlsMatch(mappingItem.url, item.url) || urlsMatch(mappingItem.displayUrl, item.url),
  );
  if (idx !== -1) {
    const promoted: MigrationSearchItem = { ...searchItems[idx], fromMapping: true };
    return [promoted, ...searchItems.slice(0, idx), ...searchItems.slice(idx + 1)];
  }
  return [{ ...mappingItem, fromMapping: true }, ...searchItems];
}

export function extractProgressSnapshot(single: SingleAbstract): EntryProgressSnapshot {
  const absoluteScore = Number(single.getAbsoluteScore()) || 0;
  let displayScore = '';
  if (absoluteScore) {
    try {
      const mode = single.getScoreMode();
      const optVal = mode?.valueToOptionValue(absoluteScore);
      const opt = mode?.getOptions().find(o => o.value === optVal);
      displayScore = opt?.label || (optVal ? `${optVal}` : `${absoluteScore}/100`);
    } catch {
      displayScore = `${absoluteScore}/100`;
    }
  }
  return {
    status: single.getStatus(),
    episode: Number(single.getEpisode()) || 0,
    volume: Number(single.getVolume()) || 0,
    absoluteScore,
    displayScore,
    streamingUrl: single.getStreamingUrl() || undefined,
  };
}

export async function inspectRemoteEntry(
  item: Pick<MigrationSearchItem, 'url' | 'malUrl'>,
): Promise<InspectedRemoteEntry> {
  const remoteSingle = getSingle(item.url);
  await remoteSingle.update();
  const malUrl =
    remoteSingle.getMalUrl() || (item.malUrl ? await item.malUrl().catch(() => null) : null);
  const url = remoteSingle.getUrl();
  return {
    single: remoteSingle,
    url,
    displayUrl: remoteSingle.getDisplayUrl() || url,
    malUrl,
    title: remoteSingle.getTitle(),
    image: remoteSingle.getImage(),
    type: remoteSingle.getType() || 'anime',
    isOnList: remoteSingle.isOnList(),
    totalEpisodes: remoteSingle.getTotalEpisodes() || 0,
    totalVolumes: remoteSingle.getTotalVolumes() || 0,
    remoteSnapshot: extractProgressSnapshot(remoteSingle),
  };
}

function mergeStatusKeepHigher(
  local: Pick<ProgressFields, 'status' | 'episode' | 'volume'>,
  remote: Pick<ProgressFields, 'status' | 'episode' | 'volume'>,
  type: 'anime' | 'manga',
): definitions.status {
  const l = local.status || definitions.status.NoState;
  const r = remote.status || definitions.status.NoState;
  if (l === definitions.status.NoState && r === definitions.status.NoState) {
    return definitions.status.PlanToWatch;
  }
  if (l === definitions.status.NoState) return r;
  if (r === definitions.status.NoState || l === r) return l;
  if (l === definitions.status.Rewatching || r === definitions.status.Rewatching) {
    return definitions.status.Rewatching;
  }
  if (l === definitions.status.Completed || r === definitions.status.Completed) {
    return definitions.status.Completed;
  }
  if (ACTIVE_STATUSES.has(l) && PLANNED_STATUSES.has(r)) return l;
  if (ACTIVE_STATUSES.has(r) && PLANNED_STATUSES.has(l)) return r;
  if ((local.episode || 0) !== (remote.episode || 0)) {
    return (local.episode || 0) > (remote.episode || 0) ? l : r;
  }
  if (type === 'manga' && (local.volume || 0) !== (remote.volume || 0)) {
    return (local.volume || 0) > (remote.volume || 0) ? l : r;
  }
  return r;
}

export function computeMergedProgress(
  local: ProgressFields,
  remote: ProgressFields & { isOnList: boolean },
  type: 'anime' | 'manga',
  strategy: ConflictStrategy,
): ProgressFields {
  if (!remote.isOnList || strategy === 'overwrite') {
    const lStatus = local.status || definitions.status.NoState;
    const rStatus = remote.status || definitions.status.NoState;
    let status = definitions.status.PlanToWatch;
    if (lStatus !== definitions.status.NoState) status = lStatus;
    else if (remote.isOnList && rStatus !== definitions.status.NoState) status = rStatus;

    return {
      status,
      episode: local.episode || 0,
      volume: type === 'manga' ? local.volume || 0 : 0,
      absoluteScore: local.absoluteScore || 0,
      streamingUrl: local.streamingUrl || remote.streamingUrl || undefined,
    };
  }

  return {
    status: mergeStatusKeepHigher(local, remote, type),
    episode: Math.max(local.episode || 0, remote.episode || 0),
    volume: type === 'manga' ? Math.max(local.volume || 0, remote.volume || 0) : 0,
    absoluteScore: remote.absoluteScore > 0 ? remote.absoluteScore : local.absoluteScore || 0,
    streamingUrl: remote.streamingUrl || local.streamingUrl || undefined,
  };
}

export async function savePageMapping(
  page: string,
  id: string,
  mappingUrl: string,
  numericId = 0,
): Promise<boolean> {
  if (!page || !id || !mappingUrl || /^local:\/\//i.test(mappingUrl)) return false;
  const key = `${page}/${id}/Search`;
  const existing = (await api.storage.get(key)) as { offset?: unknown } | null | undefined;
  const offset = typeof existing?.offset === 'number' ? existing.offset : 0;
  await api.storage.set(key, {
    id: numericId,
    url: mappingUrl,
    offset,
    provider: 'user',
    similarity: { same: true, value: 1 },
  });
  return true;
}

export async function migrateLocalEntry(options: MigrationOptions) {
  const { localSingle, remoteSingle } = options;
  const parsed = parseLocalUrl(localSingle.getUrl());
  const type = localSingle.getType() || parsed?.type || remoteSingle.getType() || 'anime';

  let synced = false;
  if (options.strategy !== 'linkOnly') {
    const localSnap = extractProgressSnapshot(localSingle);
    const remoteSnap = extractProgressSnapshot(remoteSingle);
    const merged = computeMergedProgress(
      localSnap,
      { ...remoteSnap, isOnList: remoteSingle.isOnList() },
      type,
      options.strategy,
    );

    remoteSingle.setStatus(merged.status);
    remoteSingle.setEpisode(merged.episode);
    if (type === 'manga') remoteSingle.setVolume(merged.volume);
    if (
      merged.absoluteScore > 0 ||
      (options.strategy === 'overwrite' && remoteSnap.absoluteScore > 0)
    ) {
      remoteSingle.setAbsoluteScore(merged.absoluteScore);
    }
    if (merged.streamingUrl) remoteSingle.setStreamingUrl(merged.streamingUrl);

    await remoteSingle.sync();
    const lastError = remoteSingle.getLastError() as unknown;
    if (lastError) {
      throw lastError instanceof Error
        ? lastError
        : new Error(typeof lastError === 'string' ? lastError : 'Sync failed');
    }
    synced = true;
  }

  const mappingUrl =
    options.mappingUrl ||
    remoteSingle.getMalUrl() ||
    remoteSingle.getUrl() ||
    remoteSingle.getDisplayUrl();
  const mappingUpdated = parsed
    ? await savePageMapping(
        parsed.page,
        parsed.id,
        mappingUrl,
        Number(remoteSingle.getMalId()) || 0,
      )
    : false;

  let localDeleted = false;
  if (options.deleteLocal && localSingle.isOnList()) {
    await localSingle.delete();
    localDeleted = true;
  }

  return {
    targetUrl: remoteSingle.getUrl() || remoteSingle.getDisplayUrl(),
    mappingUrl,
    mappingUpdated,
    localDeleted,
    synced,
  };
}
