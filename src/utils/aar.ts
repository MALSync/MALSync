/* eslint-disable @typescript-eslint/naming-convention -- AAR uses snake_case wire fields and HTTP headers. */
export type AarMediaType = 'anime' | 'manga';

export interface AarResult {
  id: string;
  title: string;
  url: string;
  year: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const types = {
  anime: ['anime'],
  manga: ['manga', 'manhwa', 'manhua', 'light_novel'],
};

export function aarSeed(url: string): { id: string; type: AarMediaType } {
  const parsed = new URL(url);
  const match = parsed.pathname.match(/^\/(anime|manga)\/([1-9]\d*)(?:\/|$)/);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'myanimelist.net' || !match) {
    throw new Error('AAR recommendations require a MyAnimeList anime or manga URL.');
  }
  return {
    id: `${match[1] === 'manga' ? 'mal_manga' : 'mal'}:${match[2]}`,
    type: match[1] as AarMediaType,
  };
}

export class AarClient {
  private lastRequestAt = 0;

  constructor(
    private apiKey: string,
    private fetcher: typeof fetch = fetch,
  ) {
    this.fetcher = fetcher.bind(globalThis);
  }

  async search(query: string, type: AarMediaType, signal?: AbortSignal): Promise<AarResult[]> {
    const question = query.trim();
    if (!question || question.length > 2000) {
      throw new Error('Enter a description between 1 and 2,000 characters.');
    }
    const data = await this.request(
      '/search',
      {
        question,
        catalog: 'all_sfw',
        mode: 'hybrid',
        limit: 12,
        include_text: false,
        required_ids: ['mal'],
        scope: { types: types[type], adult: false },
      },
      signal,
    );
    return this.results(data.results, type);
  }

  async recommend(url: string, signal?: AbortSignal): Promise<AarResult[]> {
    const seed = aarSeed(url);
    const resolved = await this.request(
      `/resolve?name=${encodeURIComponent(seed.id)}`,
      undefined,
      signal,
    );
    if (
      typeof resolved.resolved_work_id !== 'string' ||
      !resolved.resolved_work_id ||
      !Array.isArray(resolved.matches) ||
      !resolved.matches.some(
        (row: unknown) =>
          isRecord(row) &&
          row.work_id === resolved.resolved_work_id &&
          typeof row.type === 'string' &&
          types[seed.type].includes(row.type),
      )
    ) {
      throw new Error('This title is not available in the AAR catalog.');
    }
    const data = await this.request(
      '/recommend',
      {
        seed_work_ids: [resolved.resolved_work_id],
        catalog: 'all_sfw',
        scope: { types: types[seed.type], adult: false },
        exclude_same_franchise: true,
        include_adult: false,
        required_ids: ['mal'],
        limit: 12,
      },
      signal,
    );
    return this.results(data.recommendations, seed.type);
  }

  private results(rows: unknown, type: AarMediaType): AarResult[] {
    if (!Array.isArray(rows)) throw new Error('AAR returned an unexpected response.');
    const seen = new Set<number>();
    return rows.flatMap((row: unknown) => {
      if (!isRecord(row)) return [];
      const rawId = row.mal_id;
      if (typeof rawId !== 'number' && typeof rawId !== 'string') return [];
      const id = Number(rawId);
      if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        typeof row.type !== 'string' ||
        !types[type].includes(row.type) ||
        typeof row.title !== 'string' ||
        !row.title.trim() ||
        seen.has(id)
      )
        return [];
      seen.add(id);
      return [
        {
          id: `${type}:${id}`,
          title: row.title,
          url: `https://myanimelist.net/${type}/${id}`,
          year: Number.isInteger(row.release_year) ? String(row.release_year) : '',
        },
      ];
    });
  }

  private async request(
    path: string,
    body?: object,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const key = this.apiKey.trim();
    if (!key) throw new Error('Enter your AAR API key.');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(cancel, 30000);
    try {
      const delay = Math.max(0, 1050 - (Date.now() - this.lastRequestAt));
      if (delay)
        await new Promise<void>(resolve => {
          setTimeout(resolve, delay);
        });
      if (controller.signal.aborted) throw new Error('AAR request cancelled or timed out.');
      const response = await this.fetcher(`https://api.aarecords.tech/v2${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'x-api-key': key },
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error('AAR rejected this key. Check your API key in the AAR dashboard.');
      }
      if (response.status === 402 || response.status === 429) {
        throw new Error('AAR quota or rate limit reached. Check your plan or try later.');
      }
      if (!response.ok) throw new Error(`AAR is unavailable (HTTP ${response.status}).`);
      const data: unknown = await response.json();
      if (!isRecord(data)) {
        throw new Error('AAR returned an unexpected response.');
      }
      return data;
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('AAR returned an unexpected response.');
      if (controller.signal.aborted) throw new Error('AAR request cancelled or timed out.');
      if (error instanceof TypeError)
        throw new Error('Could not connect to AAR. Check your connection.');
      throw error;
    } finally {
      this.lastRequestAt = Date.now();
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
    }
  }
}
