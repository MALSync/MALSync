import type { StorageInterface } from './storageInterface';

declare let GM_setValue: (key: string, value: unknown) => void;
declare let GM_getValue: (key: string) => unknown;
declare let GM_deleteValue: (key: string) => void;
declare let GM_addStyle: (css: string) => void;
declare let GM_getResourceText: (resource: string) => string;
declare let GM_info: any;
declare let GM_listValues: () => string[];
declare let i18n: Record<string, string>;

export const userscriptLegacy: StorageInterface = {
  async set(key: string, value: unknown): Promise<void> {
    GM_setValue(key, value);
  },

  async get(key: string): Promise<unknown> {
    const value = GM_getValue(key);
    return value;
  },

  async remove(key: string): Promise<void> {
    GM_deleteValue(key);
  },

  async list(): Promise<Record<string, number>> {
    const reverseArray: Record<string, number> = {};
    j.$.each(GM_listValues(), function (index, cache) {
      reverseArray[cache] = index;
    });
    return reverseArray;
  },

  async addStyle(css: string): Promise<void> {
    GM_addStyle(css);
  },

  version() {
    return GM_info.script.version;
  },

  lang(selector, args) {
    let message = i18n[selector];
    if (typeof args !== 'undefined') {
      for (let argIndex = 0; argIndex < args.length; argIndex++) {
        message = message.replace(`$${argIndex + 1}`, args[argIndex]);
      }
    }
    return message;
  },

  langDirection() {
    return 'ltr';
  },

  assetUrl(filename) {
    return `https://raw.githubusercontent.com/MALSync/MALSync/master/assets/assets/${filename}`;
  },

  injectCssResource(res, head, code = null) {
    // eslint-disable-next-line jquery-unsafe-malsync/no-xss-jquery
    head.append(
      // eslint-disable-next-line jquery-unsafe-malsync/no-xss-jquery
      j
        .$('<style>')
        .attr('rel', 'stylesheet')
        .attr('type', 'text/css')
        .html(code || GM_getResourceText(res)),
    );
  },

  injectJsResource(res, head) {
    const s = document.createElement('script');
    s.text = GM_getResourceText(res);
    s.onload = function () {
      s.remove();
    };
    head.get(0).appendChild(s);
  },

  addProxyScriptToTag(tag, name) {
    // @ts-expect-error -- webpack defines proxyScripts
    const ps: { [key: string]: string } = proxyScripts;
    if (!ps[name]) throw new Error(`Proxy script ${name} not found`);
    tag.textContent = ps[name];
    return tag;
  },

  updateDom(head) {
    const s = document.createElement('script');
    s.text = `
        document.getElementsByTagName('head')[0].onclick = function(e){
          try{
            componentHandler.upgradeDom();
          }catch(e){
            console.log(e);
            setTimeout(function(){
              componentHandler.upgradeDom();
            },500);
          }
        }`;
    s.onload = function () {
      s.remove();
    };
    head.get(0).appendChild(s);
  },

  storageOnChanged() {
    // not supported
  },
};
