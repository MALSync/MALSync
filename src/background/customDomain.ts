import { ChibiListRepository } from '../pages-chibi/loader/ChibiListRepository';
import { isIframeUrl } from '../utils/manifest';

const logger = con.m('Custom Domain');

export type domainType = {
  domain: string;
  page: string;
  auto?: boolean;
  proxy?: string;
  chibi?: boolean;
  player?: boolean;
};

type scriptConfigType = chrome.scripting.RegisteredContentScript & { js: string[] };

export async function initCustomDomain() {
  updateListener();
  await registerScripts();
  logger.log('Initialed');
}

function updateListener() {
  chrome.permissions.onAdded.addListener(registerScripts);
  chrome.permissions.onRemoved.addListener(registerScripts);
  api.storage.storageOnChanged((changes, namespace) => {
    if (namespace === 'sync' && changes['settings/customDomains']) {
      logger.log('settings/customDomains changed');
      registerScripts();
    }
  });
}

async function registerScripts() {
  if (typeof chrome.scripting === 'undefined') {
    con.error('Custom Domain is not possible');
    return;
  }

  let domains: domainType[] = await api.settings.getAsync('customDomains');

  try {
    const chibiRepo = await (await ChibiListRepository.getInstance()).init();
    const chibiDomains = await chibiRepo.getPermissions();

    // Filter out custom domains that exist in chibi
    domains = domains.filter(domain => {
      return domain.player || !chibiRepo.getList()[domain.page]?.features?.customDomains;
    });

    domains = domains.concat(chibiDomains);
  } catch (e) {
    logger.error('Could not load chibi permissions', e);
  }

  // Runs on every service worker start. Re-registering blocks the browser UI thread for ~200ms (#3866)
  const state = JSON.stringify(domains);
  const lastState = await chrome.storage.session
    ?.get('customDomainScripts')
    .then(res => res.customDomainScripts)
    .catch(() => undefined);
  if (lastState === state) {
    logger.log('Scripts up to date');
    return;
  }

  await updateScripts(domains || []);
  await chrome.storage.session?.set({ customDomainScripts: state }).catch(() => {});

  const scripts = await chrome.scripting.getRegisteredContentScripts();
  logger.log(scripts);
}

// Only touches scripts that changed. Pages opened while a script is unregistered stay without MAL-Sync until they are reloaded
async function updateScripts(domains: domainType[]) {
  const wanted = new Map<string, scriptConfigType>();
  domains.forEach(domain => {
    const config = getScriptConfig(domain);
    // Domains can be shared by multiple pages, the first one is used
    if (config && !wanted.has(config.id)) wanted.set(config.id, config);
  });

  const registered = await chrome.scripting.getRegisteredContentScripts();
  const outdated = registered
    .filter(script => {
      const config = wanted.get(script.id);
      return !config || scriptKey(config) !== scriptKey(script);
    })
    .map(script => script.id);
  if (outdated.length) await chrome.scripting.unregisterContentScripts({ ids: outdated });

  const active = new Set(registered.map(script => script.id).filter(id => !outdated.includes(id)));
  await Promise.all(
    [...wanted.values()].filter(config => !active.has(config.id)).map(registerScript),
  );
}

function scriptKey(script: chrome.scripting.RegisteredContentScript) {
  return JSON.stringify([
    script.js,
    script.matches,
    Boolean(script.allFrames),
    script.runAt,
    script.world || 'ISOLATED',
  ]);
}

function getScriptConfig(domainConfig: domainType): scriptConfigType | undefined {
  if (domainConfig.page === 'hostpermission') return undefined;
  let fixDomain = domainConfig.domain;

  if (domainConfig.chibi || domainConfig.proxy) {
    // Remove port. Chibi will handle the port onsite
    fixDomain = fixDomain.replace(/:\d+/, '');
  }

  const scriptConfig: scriptConfigType = {
    id: fixDomain,
    js: ['vendor/jquery.min.js', 'i18n.js'],
    matches: [fixDomain],
    allFrames: false,
    runAt: 'document_start',
    world: undefined,
  };

  if (domainConfig.page === 'iframe' || domainConfig.player) {
    scriptConfig.js.push('content/iframe.js');
    scriptConfig.allFrames = true;
  } else if (domainConfig.chibi) {
    scriptConfig.js.push('content/chibi.js');
    scriptConfig.js.push('content/content-script.js');
  } else if (domainConfig.proxy) {
    scriptConfig.id = `${scriptConfig.id}-${domainConfig.page}`;
    scriptConfig.js = [domainConfig.proxy];
    scriptConfig.world = 'MAIN';
  } else {
    scriptConfig.js.push(`content/page_${domainConfig.page}.js`);
    scriptConfig.js.push('content/content-script.js');
  }

  return scriptConfig;
}

async function registerScript(scriptConfig: scriptConfigType) {
  try {
    await chrome.scripting.registerContentScripts([scriptConfig]);
    logger.m('registred').log(scriptConfig.id);
  } catch (e) {
    logger.error(`Could not add listener for ${scriptConfig.id}`, e);
  }
}

export async function cleanupCustomDomains() {
  const manifest = chrome.runtime.getManifest();

  const pageScripts = manifest.content_scripts!.filter(content_script => {
    return content_script.js && content_script.js.some(e => /^content\/page_/.test(e));
  });

  let pageOrigins: string[] = [];
  pageScripts.forEach((item: any) => {
    pageOrigins = pageOrigins.concat(
      item.matches.map(origin => getComparableDomains(origin)).filter(el => el),
    );
  });

  const customDomains = await api.settings.getAsync('customDomains');

  if (customDomains) {
    api.settings.set(
      'customDomains',
      customDomains.filter(customDomain => {
        const domain = getComparableDomains(customDomain.domain);
        if (!domain) return true;
        return !isIframeUrl(customDomain.domain) && !pageOrigins.some(e => e.startsWith(domain));
      }),
    );
  }
}

function getComparableDomains(domainOrigin) {
  const scriptDomain = domainOrigin.match(/^.+:\/\/?(.+)/);
  if (scriptDomain && scriptDomain.length > 1) {
    return scriptDomain[1].replace('*.', '').replace(/(\/|\/?\*)$/, '');
  }
  return '';
}
