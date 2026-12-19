<template>
  <div class="overview-local-sync">
    <FormButton color="primary" padding="small" class="sync-tracker-btn" @click="openModal()">
      <TextIcon icon="cloud_upload" mode="flex">
        {{ lang('overview_LocalSync_Button', [trackerName]) }}
      </TextIcon>
    </FormButton>

    <Modal v-model="modalModel">
      <div class="local-sync-modal stack">
        <div class="modal-header">
          <Header weight="bold" class="modal-title">
            <TextIcon icon="cloud_upload" mode="flex">
              {{ lang('overview_LocalSync_Button', [trackerName]) }}
            </TextIcon>
          </Header>
          <button type="button" class="close-btn" :disabled="migrating" @click="closeModal()">
            <span class="material-icons">close</span>
          </button>
        </div>

        <div v-if="step === 'checkingAuth'" class="center-state">
          <Spinner />
        </div>

        <div v-else-if="step === 'unauthenticated'" class="stack">
          <ErrorGeneral>
            {{
              authStatus && !authStatus.authenticated
                ? lang('overview_LocalSync_AuthRequired', [authStatus.trackerName])
                : errorMsg
            }}
          </ErrorGeneral>
          <div class="action-row">
            <FormButton
              v-if="authStatus && !authStatus.authenticated && authStatus.authenticationUrl"
              color="primary"
              :link="authStatus.authenticationUrl"
            >
              <TextIcon icon="login" mode="flex">{{ lang('settings_Authenticate') }}</TextIcon>
            </FormButton>
            <FormButton @click="initFlow()">
              <TextIcon icon="sync" mode="flex">{{ lang('overview_LocalSync_Retry') }}</TextIcon>
            </FormButton>
          </div>
        </div>

        <div v-else-if="step === 'search'" class="stack">
          <FormText
            v-model="searchQuery"
            type="search"
            icon="search"
            class="full-width"
            :clear-icon="true"
            :autofocus="true"
            :placeholder="lang('correction_Search')"
            @keydown.enter="runSearch()"
          />
          <ErrorGeneral v-if="errorMsg" class="full-width">{{ errorMsg }}</ErrorGeneral>

          <div v-if="loading" class="center-state"><Spinner /></div>

          <div v-else-if="searchResults.length" class="results-list">
            <div
              v-for="item in searchResults"
              :key="`${item.url}-${item.id}`"
              class="card-box result-card"
              :class="{ active: item.fromMapping }"
              role="button"
              tabindex="0"
              @click="selectItem(item)"
              @keydown.enter="selectItem(item)"
            >
              <div class="thumb">
                <ImageLazy :src="item.image" mode="cover" class="thumb-img" />
              </div>
              <div class="item-body">
                <div class="title-row">
                  <span class="item-title">{{ item.name }}</span>
                  <MediaLink
                    :href="item.displayUrl || item.url"
                    :force-link="true"
                    class="ext-link"
                    @click.stop
                    @keydown.enter.stop
                  >
                    <span class="material-icons">open_in_new</span>
                  </MediaLink>
                </div>
                <div v-if="item.fromMapping || item.list" class="badges">
                  <span v-if="item.fromMapping" class="badge primary">
                    <TextIcon icon="link" mode="flex" spacer="small">
                      {{ lang('overview_LocalSync_SiteMatch') }}
                    </TextIcon>
                  </span>
                  <span v-if="item.list" class="badge on-list">
                    <TextIcon icon="check_circle" mode="flex" spacer="small">
                      {{ lang('overview_LocalSync_OnList') }}
                    </TextIcon>
                  </span>
                </div>
                <div class="meta-row">
                  <span v-if="item.mediaType" class="chip">{{ item.mediaType }}</span>
                  <span v-if="item.year" class="chip">{{ item.year }}</span>
                  <span v-if="item.totalEp" class="chip">
                    {{ episodeLang(type) }}: {{ item.totalEp }}
                  </span>
                  <span v-if="item.score" class="chip">★ {{ item.score }}</span>
                </div>
              </div>
            </div>
          </div>

          <Empty
            v-else-if="!errorMsg"
            class="empty-state"
            icon="search_off"
            :text="lang('NoEntries')"
          />
        </div>

        <div v-else-if="step === 'inspecting'" class="stack">
          <ErrorGeneral v-if="errorMsg">{{ errorMsg }}</ErrorGeneral>
          <div v-else class="center-state"><Spinner /></div>
          <div class="action-row">
            <FormButton @click="backToSearch()">
              <TextIcon icon="arrow_back" mode="flex">{{ lang('back') }}</TextIcon>
            </FormButton>
            <FormButton
              v-if="errorMsg && selectedItem"
              color="primary"
              @click="selectItem(selectedItem)"
            >
              <TextIcon icon="sync" mode="flex">{{ lang('overview_LocalSync_Retry') }}</TextIcon>
            </FormButton>
          </div>
        </div>

        <div v-else-if="step === 'confirm' && inspected" class="stack">
          <div class="card-box summary-row">
            <div class="thumb">
              <ImageLazy :src="inspected.image" mode="cover" class="thumb-img" />
            </div>
            <div class="item-body">
              <div class="title-row">
                <span class="item-title">{{ inspected.title }}</span>
                <MediaLink
                  :href="inspected.displayUrl || inspected.url"
                  :force-link="true"
                  class="ext-link"
                >
                  <span class="material-icons">open_in_new</span>
                </MediaLink>
              </div>
              <div class="badges">
                <span class="badge" :class="inspected.isOnList ? 'on-list' : 'muted'">
                  {{
                    lang(
                      inspected.isOnList
                        ? 'overview_LocalSync_OnList'
                        : 'overview_LocalSync_NotOnList',
                    )
                  }}
                </span>
              </div>
            </div>
          </div>

          <div class="comparison-grid">
            <div class="card-box compare-col">
              <div class="col-header">{{ lang('overview_LocalSync_LocalColumn') }}</div>
              <div class="compare-row">
                <span class="muted-text">{{ lang('UI_Status') }}</span>
                <span class="compare-val status-val">
                  <StateDot :status="localSnapshot.status" :relative-height="true" />
                  {{ getStatusLabel(localSnapshot.status) }}
                </span>
              </div>
              <div class="compare-row">
                <span class="muted-text">{{ episodeLang(type) }}</span>
                <span class="compare-val">{{ localSnapshot.episode }}</span>
              </div>
              <div v-if="type === 'manga'" class="compare-row">
                <span class="muted-text">{{ lang('UI_Volume') }}</span>
                <span class="compare-val">{{ localSnapshot.volume }}</span>
              </div>
              <div class="compare-row">
                <span class="muted-text">{{ lang('UI_Score') }}</span>
                <span class="compare-val">
                  {{ localSnapshot.displayScore || lang('UI_Score_Not_Rated') }}
                </span>
              </div>
            </div>

            <div class="card-box compare-col">
              <div class="col-header">{{ trackerName }}</div>
              <template v-if="inspected.isOnList">
                <div class="compare-row">
                  <span class="muted-text">{{ lang('UI_Status') }}</span>
                  <span class="compare-val status-val">
                    <StateDot :status="inspected.remoteSnapshot.status" :relative-height="true" />
                    {{ getStatusLabel(inspected.remoteSnapshot.status) }}
                  </span>
                </div>
                <div class="compare-row">
                  <span class="muted-text">{{ episodeLang(type) }}</span>
                  <span class="compare-val">
                    {{ inspected.remoteSnapshot.episode
                    }}{{ inspected.totalEpisodes > 0 ? ` / ${inspected.totalEpisodes}` : '' }}
                  </span>
                </div>
                <div v-if="type === 'manga'" class="compare-row">
                  <span class="muted-text">{{ lang('UI_Volume') }}</span>
                  <span class="compare-val">
                    {{ inspected.remoteSnapshot.volume
                    }}{{ inspected.totalVolumes > 0 ? ` / ${inspected.totalVolumes}` : '' }}
                  </span>
                </div>
                <div class="compare-row">
                  <span class="muted-text">{{ lang('UI_Score') }}</span>
                  <span class="compare-val">
                    {{ inspected.remoteSnapshot.displayScore || lang('UI_Score_Not_Rated') }}
                  </span>
                </div>
              </template>
              <div v-else class="muted-text small-pad">
                {{ lang('overview_LocalSync_NotOnList') }}
              </div>
            </div>
          </div>

          <div v-if="inspected.isOnList" class="stack tight">
            <div class="section-label">{{ lang('overview_LocalSync_ConflictTitle') }}</div>
            <label
              v-for="opt in strategyOptions"
              :key="opt.value"
              class="card-box strategy-card"
              :class="{ active: strategy === opt.value, disabled: migrating }"
            >
              <input
                v-model="strategy"
                type="radio"
                name="local-sync-strategy"
                :value="opt.value"
                :disabled="migrating"
              />
              <div>
                <div class="option-title">{{ opt.title }}</div>
                <div class="option-desc">{{ opt.description }}</div>
              </div>
            </label>
          </div>

          <div
            v-if="single.isOnList()"
            class="card-box delete-row"
            :class="{ disabled: migrating }"
          >
            <FormCheckbox v-model="deleteLocal" />
            <div class="delete-text" @click="if (!migrating) deleteLocal = !deleteLocal;">
              <div class="option-title">{{ lang('overview_LocalSync_DeleteLocal') }}</div>
              <div class="option-desc">{{ lang('overview_LocalSync_DeleteLocalHint') }}</div>
            </div>
          </div>

          <ErrorGeneral v-if="errorMsg" class="full-width">{{ errorMsg }}</ErrorGeneral>

          <div class="modal-footer">
            <FormButton :disabled="migrating" @click="backToSearch()">
              <TextIcon icon="arrow_back" mode="flex">{{ lang('back') }}</TextIcon>
            </FormButton>
            <FormButton color="primary" :disabled="migrating" @click="confirmMigration()">
              <TextIcon
                :icon="
                  migrating
                    ? 'sync'
                    : inspected.isOnList && strategy === 'linkOnly'
                      ? 'link'
                      : 'cloud_upload'
                "
                mode="flex"
              >
                {{ confirmLabel }}
              </TextIcon>
            </FormButton>
          </div>
        </div>
      </div>
    </Modal>
  </div>
</template>

<script lang="ts" setup>
/* cspell:ignore Autenticated */
import { computed, onBeforeUnmount, PropType, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  checkTrackerAuth,
  ConflictStrategy,
  extractProgressSnapshot,
  getActiveOnlineTracker,
  getInitialSearchQuery,
  InspectedRemoteEntry,
  inspectRemoteEntry,
  lookupSiteMapping,
  mergeMappingWithSearchResults,
  migrateLocalEntry,
  MigrationSearchItem,
  parseLocalUrl,
  resolveMappingSearchItem,
  searchActiveTracker,
} from '../../../_provider/Local/migrate';
import * as definitions from '../../../_provider/definitions';
import { NotAutenticatedError } from '../../../_provider/Errors';
import { SingleAbstract } from '../../../_provider/singleAbstract';
import { urlToSlug } from '../../../utils/slugs';
import Empty from '../empty.vue';
import ErrorGeneral from '../error/error-general.vue';
import FormButton from '../form/form-button.vue';
import FormCheckbox from '../form/form-checkbox.vue';
import FormText from '../form/form-text.vue';
import Header from '../header.vue';
import ImageLazy from '../image-lazy.vue';
import MediaLink from '../media-link.vue';
import Modal from '../modal.vue';
import Spinner from '../spinner.vue';
import StateDot from '../state-dot.vue';
import TextIcon from '../text-icon.vue';

type Step = 'checkingAuth' | 'unauthenticated' | 'search' | 'inspecting' | 'confirm';

const props = defineProps({
  single: { type: Object as PropType<SingleAbstract>, required: true },
  type: { type: String as PropType<'anime' | 'manga'>, required: true },
});

const router = useRouter();
const episodeLang = utils.episode;

const modalOpen = ref(false);
const migrating = ref(false);
const loading = ref(false);
const step = ref<Step>('checkingAuth');
const errorMsg = ref('');
const authStatus = ref<Awaited<ReturnType<typeof checkTrackerAuth>> | null>(null);

const searchQuery = ref('');
const searchResults = ref<MigrationSearchItem[]>([]);
const mappingItem = ref<MigrationSearchItem | null>(null);
const selectedItem = ref<MigrationSearchItem | null>(null);
const inspected = shallowRef<InspectedRemoteEntry | null>(null);
const strategy = ref<ConflictStrategy>('keepHigher');
const deleteLocal = ref(true);

let reqToken = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let skipNextWatch = false;

const modalModel = computed({
  get: () => modalOpen.value,
  set: val => {
    if (!val && migrating.value) return;
    modalOpen.value = val;
  },
});

const trackerInfo = computed(() => getActiveOnlineTracker(props.type));
const trackerName = computed(() => authStatus.value?.trackerName || trackerInfo.value?.title || '');
const localSnapshot = computed(() => extractProgressSnapshot(props.single));

const strategyOptions = computed(() => [
  {
    value: 'overwrite' as ConflictStrategy,
    title: api.storage.lang('overview_LocalSync_StrategyOverwriteTitle'),
    description: api.storage.lang('overview_LocalSync_StrategyOverwriteDesc'),
  },
  {
    value: 'keepHigher' as ConflictStrategy,
    title: api.storage.lang('overview_LocalSync_StrategyKeepHigherTitle'),
    description: api.storage.lang('overview_LocalSync_StrategyKeepHigherDesc'),
  },
  {
    value: 'linkOnly' as ConflictStrategy,
    title: api.storage.lang('overview_LocalSync_StrategyLinkOnlyTitle'),
    description: api.storage.lang('overview_LocalSync_StrategyLinkOnlyDesc'),
  },
]);

const confirmLabel = computed(() => {
  if (migrating.value) return api.storage.lang('Loading');
  if (inspected.value?.isOnList && strategy.value === 'linkOnly') {
    return api.storage.lang('overview_LocalSync_ConfirmLink');
  }
  return api.storage.lang('overview_LocalSync_Button', [trackerName.value]);
});

function toMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return typeof err === 'string' && err ? err : 'Error';
}

function clearDebounce() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function getStatusLabel(statusValue: definitions.status): string {
  switch (statusValue) {
    case definitions.status.Watching:
      return api.storage.lang(`UI_Status_watching_${props.type}`);
    case definitions.status.Completed:
      return api.storage.lang('UI_Status_Completed');
    case definitions.status.Onhold:
      return api.storage.lang('UI_Status_OnHold');
    case definitions.status.Dropped:
      return api.storage.lang('UI_Status_Dropped');
    case definitions.status.PlanToWatch:
      return api.storage.lang(`UI_Status_planTo_${props.type}`);
    case definitions.status.Rewatching:
      return api.storage.lang(`UI_Status_Rewatching_${props.type}`);
    case definitions.status.Considering:
      return api.storage.lang('UI_Status_Considering');
    default:
      return '—';
  }
}

function setUnauthenticated() {
  if (authStatus.value) authStatus.value = { ...authStatus.value, authenticated: false };
  step.value = 'unauthenticated';
}

async function runSearch(includeMapping = false) {
  clearDebounce();
  const syncMode = authStatus.value?.syncMode || trackerInfo.value?.syncMode;
  if (!syncMode) return;

  const token = ++reqToken;
  const trimmed = searchQuery.value.trim();
  loading.value = true;
  errorMsg.value = '';

  try {
    let mappingAuthError: NotAutenticatedError | null = null;
    const mappingPromise = includeMapping
      ? (() => {
          const parsed = parseLocalUrl(props.single.getUrl());
          if (!parsed) return Promise.resolve(null);
          return lookupSiteMapping(parsed.page, props.type, parsed.id, syncMode)
            .then(m => (m ? resolveMappingSearchItem(m, props.type) : null))
            .catch(err => {
              if (err instanceof NotAutenticatedError) mappingAuthError = err;
              return null;
            });
        })()
      : Promise.resolve(mappingItem.value);

    const shortMal =
      trimmed.length > 0 && trimmed.length < 3 && (syncMode === 'MAL' || syncMode === 'MALAPI');
    let searchErr: unknown = null;
    const searchPromise =
      trimmed && !shortMal
        ? searchActiveTracker(trimmed, props.type, syncMode).catch(err => {
            searchErr = err;
            return [] as MigrationSearchItem[];
          })
        : Promise.resolve([] as MigrationSearchItem[]);

    const [resolvedMapping, items] = await Promise.all([mappingPromise, searchPromise]);
    if (token !== reqToken || !modalOpen.value) return;

    if (mappingAuthError || searchErr instanceof NotAutenticatedError) {
      setUnauthenticated();
      return;
    }

    mappingItem.value = resolvedMapping;
    if (shortMal || (searchErr && /3 characters/i.test(toMessage(searchErr)))) {
      errorMsg.value = api.storage.lang('overview_LocalSync_SearchMinChars');
    } else if (searchErr) {
      errorMsg.value = toMessage(searchErr);
    }
    searchResults.value = mergeMappingWithSearchResults(resolvedMapping, items);
  } finally {
    if (token === reqToken) loading.value = false;
  }
}

async function initFlow() {
  clearDebounce();
  const token = ++reqToken;
  step.value = 'checkingAuth';
  errorMsg.value = '';
  selectedItem.value = null;
  inspected.value = null;
  mappingItem.value = null;
  searchResults.value = [];

  try {
    const status = await checkTrackerAuth(props.type, trackerInfo.value?.syncMode);
    if (token !== reqToken || !modalOpen.value) return;
    authStatus.value = status;
    if (!status.authenticated) {
      step.value = 'unauthenticated';
      return;
    }

    const initial = getInitialSearchQuery(props.single);
    if (searchQuery.value !== initial) {
      skipNextWatch = true;
      searchQuery.value = initial;
    }
    step.value = 'search';
    await runSearch(true);
  } catch (err) {
    if (token !== reqToken || !modalOpen.value) return;
    if (err instanceof NotAutenticatedError) {
      setUnauthenticated();
    } else {
      errorMsg.value = toMessage(err);
      step.value = 'unauthenticated';
    }
  }
}

async function selectItem(item: MigrationSearchItem) {
  selectedItem.value = item;
  errorMsg.value = '';
  inspected.value = null;
  step.value = 'inspecting';
  const token = ++reqToken;

  try {
    const result = await inspectRemoteEntry(item);
    if (token !== reqToken || !modalOpen.value) return;
    inspected.value = result;
    strategy.value = result.isOnList ? 'keepHigher' : 'overwrite';
    deleteLocal.value = props.single.isOnList();
    step.value = 'confirm';
  } catch (err) {
    if (token !== reqToken || !modalOpen.value) return;
    if (err instanceof NotAutenticatedError) {
      setUnauthenticated();
    } else {
      errorMsg.value = toMessage(err);
    }
  }
}

function backToSearch() {
  if (migrating.value) return;
  reqToken++;
  errorMsg.value = '';
  inspected.value = null;
  step.value = 'search';
}

async function confirmMigration() {
  if (migrating.value || !inspected.value) return;
  migrating.value = true;
  errorMsg.value = '';

  try {
    const result = await migrateLocalEntry({
      localSingle: props.single,
      remoteSingle: inspected.value.single,
      strategy: inspected.value.isOnList ? strategy.value : 'overwrite',
      deleteLocal: props.single.isOnList() ? deleteLocal.value : false,
      mappingUrl: inspected.value.malUrl || inspected.value.url,
    });

    modalOpen.value = false;
    const slugObj = urlToSlug(result.targetUrl);
    if (slugObj.path) {
      await (result.localDeleted
        ? router.replace({ name: 'Overview', params: slugObj.path })
        : router.push({ name: 'Overview', params: slugObj.path }));
    }
  } catch (err) {
    errorMsg.value = toMessage(err);
  } finally {
    migrating.value = false;
  }
}

const openModal = () => {
  modalOpen.value = true;
  initFlow();
};

const closeModal = () => {
  if (!migrating.value) modalOpen.value = false;
};

watch(searchQuery, () => {
  if (skipNextWatch) {
    skipNextWatch = false;
    return;
  }
  if (step.value !== 'search') return;
  clearDebounce();
  debounceTimer = setTimeout(() => runSearch(false), 350);
});

watch(modalOpen, isOpen => {
  if (!isOpen) {
    clearDebounce();
    reqToken++;
    migrating.value = false;
  }
});

onBeforeUnmount(() => {
  clearDebounce();
  reqToken++;
});
</script>

<style lang="less" scoped>
@import '../../less/_globals.less';

.overview-local-sync {
  margin-top: @spacer-half;
}

.sync-tracker-btn {
  width: 100%;
  display: flex;
  justify-content: center;
}

.local-sync-modal {
  .border-radius();

  background-color: var(--cl-foreground-solid);
  color: var(--cl-text);
  width: min(640px, 92vw);
  padding: @spacer;
  box-sizing: border-box;

  .__breakpoint-popup__({
    padding: @spacer-half;
  });
}

.stack {
  display: flex;
  flex-direction: column;
  gap: @spacer-half;

  &.tight {
    gap: 8px;
  }
}

.full-width {
  width: 100%;
  box-sizing: border-box;
}

.modal-header,
.modal-footer,
.title-row,
.compare-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.modal-title {
  margin: 0;
  font-size: 1.15rem;
}

.close-btn {
  .link();

  background: transparent;
  border: none;
  color: var(--cl-light-text);
  padding: 4px;
  display: inline-flex;
  border-radius: 50%;

  &:hover:not(:disabled) {
    color: var(--cl-text);
    background-color: var(--cl-backdrop);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.center-state {
  display: flex;
  justify-content: center;
  padding: @spacer-half 0;
}

.action-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: @spacer-half;
}

.results-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 55vh;
  overflow-y: auto;
}

.card-box {
  .border-radius();

  background-color: var(--cl-backdrop);
  padding: 10px;
}

.result-card,
.strategy-card {
  .link();

  display: flex;
  gap: 10px;
  border: 2px solid transparent;
  transition: border-color @fast-transition ease;

  &:hover,
  &:focus-visible {
    border-color: var(--cl-border-hover);
    outline: none;
  }

  &.active {
    border-color: var(--cl-primary);
  }
}

.strategy-card {
  align-items: flex-start;

  input[type='radio'] {
    margin-top: 3px;
    accent-color: var(--cl-primary);
    flex-shrink: 0;
  }
}

.summary-row,
.delete-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.delete-row {
  align-items: flex-start;

  :deep(.checkbox) {
    flex-shrink: 0;
  }

  .delete-text {
    .link();

    flex: 1;
  }
}

.disabled {
  opacity: 0.6;
  pointer-events: none;
}

.thumb {
  .border-radius-small();

  width: 48px;
  height: 68px;
  flex-shrink: 0;
  overflow: hidden;
  background-color: var(--cl-background-solid);

  .thumb-img {
    width: 100%;
    height: 100%;
  }
}

.item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.item-title {
  font-weight: 600;
  word-break: break-word;
}

.ext-link {
  color: var(--cl-light-text);
  display: inline-flex;
  flex-shrink: 0;

  .material-icons {
    font-size: 18px;
  }

  &:hover {
    color: var(--cl-primary);
  }
}

.badges,
.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.badge {
  .border-pill();

  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  font-size: @tiny-text;
  font-weight: 600;

  &.primary {
    background-color: var(--cl-primary);
    color: var(--cl-primary-contrast);
  }

  &.on-list {
    background-color: var(--cl-state-1);
    color: white;
  }

  &.muted {
    background-color: var(--cl-foreground-solid);
    color: var(--cl-light-text);
  }
}

.chip {
  .border-radius-small();

  background-color: var(--cl-foreground-solid);
  color: var(--cl-light-text);
  font-size: @tiny-text;
  padding: 2px 6px;
}

.empty-state {
  padding: @spacer-half 0;

  :deep(.icon) {
    font-size: 72px;
  }
}

.comparison-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: @spacer-half;

  .__breakpoint-small__({
    grid-template-columns: 1fr;
  });
}

.compare-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: @small-text;

  .col-header {
    font-weight: 700;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--cl-foreground-solid);
  }
}

.compare-val {
  font-weight: 600;
  text-align: right;
}

.status-val {
  display: inline-flex;
  align-items: center;
}

.muted-text {
  color: var(--cl-light-text);
}

.small-pad {
  padding: 6px 0;
}

.section-label,
.option-title {
  font-weight: 600;
  font-size: @small-text;
}

.option-desc {
  color: var(--cl-light-text);
  font-size: @tiny-text;
  margin-top: 2px;
}
</style>
