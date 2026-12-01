setGlobals();
import { expect } from 'chai';
import type { listElement } from '../../../../src/_provider/listAbstract';
import * as sync from '../../../../src/utils/syncHandler';
import * as Api from '../../utils/apiStub';

function setGlobals() {
  global.con = require('../../../../src/utils/console');
  global.con.log = function() {};
  global.con.error = function() {};
  global.con.info = function() {};
}

const helper = {
  getItem() {
    return {
      title: 'test',
      type: 'anime',
      uid: 22,
      malId: 19815,
      score: 6,
      watchedEp: 15,
      totalEp: 24,
      status: 6,
      startDate: null,
      finishDate: null,
      rewatchCount: 0,
      diff: {},
      url: 'https://myanimelist.net/anime/19815',
    };
  },
  getMasterSlave() {
    const el = {
      diff: false,
      master: helper.getItem(),
      slaves: [helper.getItem(), helper.getItem()],
    };

    el.slaves[0].url = 'https://kitsu.app/anime/no-game-no-life';
    el.slaves[1].url = 'https://anilist.co/anime/19815/No-Game-No-Life/';
    return el;
  },
};

describe('Sync Handling', function() {
  before(function() {
    setGlobals();
  });
  describe('getType', function() {
    it('Myanimelist', function() {
      expect(sync.getType('https://myanimelist.net/anime/19815/No_Game_No_Life')).to.equal('MAL');
    });
    it('AniList', function() {
      expect(sync.getType('https://anilist.co/anime/19815/No-Game-No-Life/')).to.equal('ANILIST');
    });
    it('Kitsu', function() {
      expect(sync.getType('https://kitsu.app/anime/no-game-no-life')).to.equal('KITSU');
    });
    it('AnimeOshi', function() {
      expect(sync.getType('https://www.animeoshi.com/anime/no-game-no-life')).to.equal('ANIMEOSHI');
    });
    it('Simkl', function() {
      expect(sync.getType('https://simkl.com/anime/46128/no-game-no-life')).to.equal('SIMKL');
    });
    it('Shiki', function() {
      expect(sync.getType('https://shikimori.one/animes/z19815-no-game-no-life')).to.equal('SHIKI');
    });
    it('Shiki', function () {
      expect(sync.getType('https://shikimori.io/animes/z19815-no-game-no-life')).to.equal('SHIKI');
    });
    it('Random', function() {
      expect(() => sync.getType('Random')).to.throw();
    });
  });

  it('handles a missing master list', function() {
    expect(() => sync.generateSync(null, [], [], {}, [])).not.to.throw();
  });

  describe('changeCheck', function() {
    it('No Change', function() {
      const item = helper.getMasterSlave();
      sync.changeCheck(item);
      expect(item.diff).to.equal(false);
    });

    it('No Master', function() {
      const item = helper.getMasterSlave();
      item.slaves[0].watchedEp = 22;
      delete item.master;
      sync.changeCheck(item);
      expect(item.diff).to.equal(false);
    });

    it('Slave Change', function() {
      const item = helper.getMasterSlave();
      item.slaves[0].watchedEp = 22;
      const diff = { watchedEp: 15 };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal({});
    });

    it('Master Change', function() {
      const item = helper.getMasterSlave();
      item.master.watchedEp = 22;
      const diff = { watchedEp: 22 };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Score Change', function() {
      const item = helper.getMasterSlave();
      item.master.score = 2;
      const diff = { score: 2 };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Episode Change', function() {
      const item = helper.getMasterSlave();
      item.master.watchedEp = 22;
      const diff = { watchedEp: 22 };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Status Change', function() {
      const item = helper.getMasterSlave();
      item.master.status = 2;
      const diff = { status: 2 };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Start Date Change', function() {
      const item = helper.getMasterSlave();
      // @ts-ignore
      item.master.startDate = '1970-01-01';
      const diff = { startDate: '1970-01-01' };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Finish Date Change', function() {
      const item = helper.getMasterSlave();
      // @ts-ignore
      item.master.finishDate = '1970-01-01';
      const diff = { finishDate: '1970-01-01' };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Rewatch Count Change', function() {
      const item = helper.getMasterSlave();
      item.master.rewatchCount = 2;
      const diff = { rewatchCount: 2 };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff);
      expect(item.slaves[1].diff).to.deep.equal(diff);
    });

    it('Master Complete', function() {
      const item = helper.getMasterSlave();
      item.master.status = 2;
      item.master.watchedEp = 2;
      item.slaves[1].totalEp = 22;
      const diff1 = {
        status: 2,
        watchedEp: 24,
      };
      const diff2 = {
        status: 2,
        watchedEp: 22,
      };
      sync.changeCheck(item);
      expect(item.diff).to.equal(true);
      expect(item.slaves[0].diff).to.deep.equal(diff1);
      expect(item.slaves[1].diff).to.deep.equal(diff2);
    });
  });

  describe('missingCheck', function() {
    const typeArray = ['MAL', 'KITSU', 'ANILIST'];

    it('No missing', function() {
      const item = helper.getMasterSlave();
      const miss = [];
      sync.missingCheck(item, miss, typeArray);
      expect(miss).to.deep.equal([]);
    });

    it('missing', function() {
      const item = helper.getMasterSlave();
      const res: any = helper.getItem();
      const miss = [];
      item.slaves.pop();
      res.syncType = 'ANILIST';
      res.error = null;
      delete res.diff;
      delete res.totalEp;
      delete res.uid;

      sync.missingCheck(item, miss, typeArray);
      expect(miss).to.deep.equal([res]);
    });

    it('No Master', function() {
      const item = helper.getMasterSlave();
      const res: any = helper.getItem();
      const miss = [];
      item.slaves.pop();
      res.syncType = 'ANILIST';
      res.error = null;
      delete res.diff;
      delete res.totalEp;
      delete res.uid;

      delete item.master;

      sync.missingCheck(item, miss, typeArray);
      expect(miss).to.deep.equal([]);
    });
  });

  describe('mapToArray', function() {
    it('Master', function() {
      const list = {};
      const item = helper.getItem();
      const item2 = helper.getItem();
      item2.malId = 3123;
      sync.mapToArray([item, item2], list, true);
      expect(list[item.malId].master).to.deep.equal(item);
      expect(list[item.malId].slaves).to.deep.equal([]);
      expect(list[3123].master).to.deep.equal(item2);
      expect(list[3123].slaves).to.deep.equal([]);
    });

    it('Slaves', function() {
      const list = {};
      const item = helper.getItem();
      const item2 = helper.getItem();
      item2.malId = 3123;
      sync.mapToArray([item], list, true);
      sync.mapToArray([item, item2], list, false);
      sync.mapToArray([item, item2], list, false);
      expect(list[item.malId].master).to.deep.equal(item);
      expect(list[item.malId].slaves).to.deep.equal([item, item]);
      expect(list[3123].master).to.deep.equal({});
      expect(list[3123].slaves).to.deep.equal([item2, item2]);
    });

    it('No Mal id', function() {
      const list = {};
      const item = helper.getItem();
      const item2 = helper.getItem();
      item2.malId = NaN;
      sync.mapToArray([item], list, true);
      sync.mapToArray([item], list, false);
      sync.mapToArray([item2], list, false);
      expect(list[item.malId].master).to.deep.equal(item);
      expect(list[item.malId].slaves).to.deep.equal([item]);
    });
  });

  describe('getListProvider', function() {
    const providerList = sync.getListProvider({
      mal: { text: 'mal', list: null, master: false },
      anilist: { text: 'anilist', list: null, master: false },
      kitsu: { text: 'kitsu', list: null, master: false },
      mangabaka: { text: 'mangabaka', list: null, master: false },
      simkl: { text: 'simkl', list: null, master: false },
      shiki: { text: 'shiki', list: null, master: false },
      animeoshi: { text: 'animeoshi', list: null, master: false },
    });
    it('providerType', function() {
      for (const i in providerList) {
        expect(providerList[i].providerType).to.be.oneOf(['MAL', 'ANILIST', 'KITSU', 'MANGABAKA', 'SIMKL', 'SHIKI', 'ANIMEOSHI']);
      }
    });
    it('providerSettings', function() {
      for (const i in providerList) {
        expect(providerList[i].providerSettings.text).to.be.oneOf(['mal', 'anilist', 'kitsu', 'mangabaka', 'simkl', 'shiki', 'animeoshi']);
      }
    });
  });

  describe('retrieveLists', function() {
    function getProviderListList() {
      const providerList = sync.getListProvider({
        mal: {
          text: 'Init',
          list: null,
          master: false,
        },
        anilist: {
          text: 'Init',
          list: null,
          master: false,
        },
        kitsu: {
          text: 'Init',
          list: null,
          master: false,
        },
        mangabaka: {
          text: 'Init',
          list: null,
          master: false,
        },
        simkl: {
          text: 'Init',
          list: null,
          master: false,
        },
        shiki: {
          text: 'Init',
          list: null,
          master: false,
        },
        animeoshi: {
          text: 'Init',
          list: null,
          master: false,
        }
      });

      return providerList;
    }

    const providers = getProviderListList();

    async function getListStub(
      provider: Parameters<typeof sync.getList>[0],
      type: 'anime' | 'manga',
    ): Promise<listElement[]> {
      const { providerType } = providers.find(entry => entry.listProvider === provider)!;
      return [
        {
          ...helper.getItem(),
          uid: providerType,
          type,
          apiCacheKey: 19815,
          cacheKey: 19815,
          image: '',
          tags: '',
          fn: {
            continueUrl: () => '',
            initProgress: async () => {},
            progress: null,
          },
        },
      ];
    }

    it('MAL Master', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'MAL',
          syncModeSimkl: 'MAL',
          splitTracking: false,
        },
      });
      Api.setStub(stub);

      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'anime', getListStub);

      expect(res.master && res.master[0].uid).equal('MAL');
      expect(res.slaves.map(list => list[0].uid)).to.not.include('MAL');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.typeArray).to.deep.equal(['MAL', 'ANILIST', 'KITSU', 'MANGABAKA', 'SIMKL', 'SHIKI', 'ANIMEOSHI']);
    });

    it('ANILIST Master', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'ANILIST',
          syncModeSimkl: 'ANILIST',
          splitTracking: false,
        },
      });
      Api.setStub(stub);

      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'anime', getListStub);

      expect(res.master && res.master[0].uid).equal('ANILIST');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.slaves.map(list => list[0].uid)).to.not.include('ANILIST');
    });

    it('KITSU Master', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'KITSU',
          syncModeSimkl: 'KITSU',
          splitTracking: false,
        },
      });
      Api.setStub(stub);
      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'anime', getListStub);

      expect(res.master && res.master[0].uid).equal('KITSU');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.slaves.map(list => list[0].uid)).to.not.include('KITSU');
    });

    it('SIMKL Master', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'SIMKL',
          syncModeSimkl: 'MAL',
          splitTracking: false,
        },
      });
      Api.setStub(stub);

      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'anime', getListStub);

      expect(res.master && res.master[0].uid).equal('SIMKL');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.slaves.map(list => list[0].uid)).to.not.include('SIMKL');
    });

    it('SIMKL MAL Master', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'SIMKL',
          syncModeSimkl: 'MAL',
          splitTracking: false,
        },
      });
      Api.setStub(stub);

      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'manga', getListStub);

      expect(res.master && res.master[0].uid).equal('MAL');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.slaves.map(list => list[0].uid)).to.not.include('MAL');
    });

    it('SHIKI Master', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'SHIKI',
          syncModeSimkl: 'SHIKI',
          splitTracking: false,
        },
      });
      Api.setStub(stub);
      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'anime', getListStub);

      expect(res.master && res.master[0].uid).equal('SHIKI');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.slaves.map(list => list[0].uid)).to.not.include('SHIKI');
    });

    it('MANGABAKA Master', async function () {
      const stub = Api.getStub({
        settings: {
          syncMode: 'MANGABAKA',
          syncModeSimkl: 'MAL',
          splitTracking: false,
        },
      });
      Api.setStub(stub);
      const providerList = getProviderListList();
      const res = await sync.retrieveLists(providerList, 'manga', getListStub);

      expect(res.master && res.master[0].uid).equal('MANGABAKA');
      expect(res.slaves).to.have.length(res.typeArray.length - 1);
      expect(res.slaves.map(list => list[0].uid)).to.not.include('MANGABAKA');
    });


    it('typeArray', async function() {
      const stub = Api.getStub({
        settings: {
          syncMode: 'MAL',
          syncModeSimkl: 'MAL',
          splitTracking: false,
        },
      });
      Api.setStub(stub);

      const providerList = getProviderListList();
      const kitsu = providerList.find(entry => entry.providerType === 'KITSU')!;
      const res = await sync.retrieveLists(providerList, 'anime', async (provider, type) => {
        if (provider === kitsu.listProvider) throw [];
        return getListStub(provider, type);
      });

      expect(res.typeArray).to.deep.equal(['MAL', 'ANILIST', 'MANGABAKA', 'SIMKL', 'SHIKI', 'ANIMEOSHI']);
    });
  });
});
