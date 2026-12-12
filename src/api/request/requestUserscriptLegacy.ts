import { requestInterface } from './requestInterface';
import { xhrResponseI } from '../messageInterface';
import { defaultImg } from '../../background/notifications';
import { AniListRateLimiter, isAniListRequest } from './anilistRateLimit';

const aniListRequests = new AniListRateLimiter();

declare let GM_xmlhttpRequest: any;
declare let GM_notification: (details: {
  title: string;
  text: string;
  image: string;
  timeout: number;
  onclick: () => void;
}) => void;

export const requestUserscriptLegacy: requestInterface = {
  async xhr(method, url, retry = 0): Promise<any> {
    if (retry === 0 && isAniListRequest(typeof url === 'string' ? url : url.url)) {
      const response = await aniListRequests.request(
        () => requestUserscriptLegacy.xhr(method, url, -1),
        active => {
          api.storage.set('rateLimit', active);
        },
      );
      if (response.status === 429) throw new Error('AniList rate limit: please try again later.');
      return response;
    }
    return new Promise((resolve, reject) => {
      const request = {
        method,
        url,
        synchronous: false,
        headers: {},
        data: null,
        timeout: retry === -1 ? 30000 : 0,
        onerror: () => reject(new Error('Network request failed')),
        ontimeout: () => reject(new Error('Network request timed out')),
        onload(response) {
          if (response.status === 429 && retry !== -1) {
            if (retry > 3 || utils.rateLimitExclude.test(response.finalUrl)) {
              reject(new Error('Rate limit Timeout'));
              return;
            }
            con.error('RATE LIMIT');
            api.storage.set('rateLimit', true);
            setTimeout(() => {
              api.storage.set('rateLimit', false);
              resolve(requestUserscriptLegacy.xhr(method, url, retry + 1));
            }, 30000);
            return;
          }
          const responseObj: xhrResponseI = {
            finalUrl: response.finalUrl,
            responseText: response.responseText,
            status: response.status,
            rateLimitHeaders: {},
          };
          (response.responseHeaders ?? '').split(/\r?\n/).forEach(line => {
            const separator = line.indexOf(':');
            const key = line.slice(0, separator).trim().toLowerCase();
            if (separator > 0 && (key === 'retry-after' || key.startsWith('x-ratelimit-'))) {
              responseObj.rateLimitHeaders![key] = line.slice(separator + 1).trim();
            }
          });
          resolve(responseObj);
        },
      };
      if (typeof url === 'object') {
        request.url = url.url;
        request.headers = url.headers;
        request.data = url.data;
      }

      request.url = encodeURI(request.url as string);
      if (
        utils.isDomainMatching(request.url, 'malsync.moe') ||
        utils.isDomainMatching(request.url, 'simkl.com')
      ) {
        // @ts-ignore
        request.headers.version = api.storage.version();
        // @ts-ignore
        request.headers.type = 'userscript';
      }
      GM_xmlhttpRequest(request);
    });
  },
  notification(options) {
    GM_notification({
      title: options.title,
      text: options.text,
      image: options.image ?? defaultImg,
      timeout: options.sticky ? 0 : 10,
      onclick: () => {
        window.open(options.url, '_blank');
      },
    });
  },
  database(call, param) {
    return Promise.resolve(undefined);
  },
};
