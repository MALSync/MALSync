<template>
  <details class="aar-discovery" @toggle="onToggle">
    <summary>{{ seedUrl ? 'Similar titles with AAR' : 'Search by description with AAR' }}</summary>
    <p>
      AAR is an optional external discovery service. Your description or selected title is sent only
      when you submit. Your key stays in memory until this page closes.
      <a href="https://aarecords.tech/signup" target="_blank" rel="noopener noreferrer">
        Register for a free API key
      </a>
      (daily quotas apply).
      <a href="https://aarecords.tech/pricing" target="_blank" rel="noopener noreferrer">Quotas</a>
      ·
      <a href="https://aarecords.tech/privacy" target="_blank" rel="noopener noreferrer">Privacy</a>
    </p>
    <form @submit.prevent="run">
      <label>
        AAR API key
        <input v-model="aarApiKey" type="password" autocomplete="off" spellcheck="false" required />
      </label>
      <label v-if="!seedUrl">
        Describe the story, themes, or mood
        <textarea v-model="query" maxlength="2000" rows="3" required />
      </label>
      <button type="submit" :disabled="busy || !aarApiKey.trim()">
        {{ busy ? 'Loading…' : seedUrl ? 'Find similar titles' : 'Search by meaning' }}
      </button>
      <button v-if="busy" type="button" @click="cancel">Cancel</button>
      <button v-if="aarApiKey" type="button" @click="forgetKey">Forget key</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="searched && !busy && !results.length" role="status">No matching titles found.</p>
    <ul v-if="results.length" aria-label="AAR results">
      <li v-for="item in results" :key="item.id">
        <MediaLink :href="item.url">{{ item.title }}</MediaLink>
        <span v-if="item.year"> ({{ item.year }})</span>
      </li>
    </ul>
  </details>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref, watch, PropType } from 'vue';
import { AarClient, AarMediaType, AarResult } from '../../utils/aar';
import MediaLink from './media-link.vue';
import { aarApiKey } from './aar-discovery-state';

const props = defineProps({
  type: { type: String as PropType<AarMediaType>, default: 'anime' },
  seedUrl: { type: String, default: '' },
});
const query = ref('');
const results = ref<AarResult[]>([]);
const error = ref('');
const busy = ref(false);
const searched = ref(false);
let active: AbortController | undefined;

function cancel() {
  active?.abort();
  active = undefined;
  busy.value = false;
}

function reset() {
  cancel();
  results.value = [];
  error.value = '';
  searched.value = false;
}

function forgetKey() {
  reset();
  aarApiKey.value = '';
}

function onToggle(event: Event) {
  if (!(event.target as HTMLDetailsElement).open) cancel();
}

async function run() {
  if (busy.value) return;
  const controller = new AbortController();
  active = controller;
  busy.value = true;
  error.value = '';
  results.value = [];
  searched.value = true;
  try {
    const client = new AarClient(aarApiKey.value);
    const items = props.seedUrl
      ? await client.recommend(props.seedUrl, controller.signal)
      : await client.search(query.value, props.type, controller.signal);
    if (active === controller) results.value = items;
  } catch (cause) {
    if (active === controller) {
      error.value = cause instanceof Error ? cause.message : 'Could not load AAR results.';
    }
  } finally {
    if (active === controller) {
      busy.value = false;
      active = undefined;
    }
  }
}

watch(() => [props.type, props.seedUrl, aarApiKey.value], reset);
onBeforeUnmount(cancel);
</script>

<style lang="less" scoped>
.aar-discovery {
  overflow-wrap: anywhere;
  margin: 10px;
  padding: 12px;
  border: 1px solid currentcolor;
  border-radius: 6px;

  summary {
    cursor: pointer;
    font-weight: bold;
  }

  p {
    margin: 10px 0;
    line-height: 1.5;
  }

  form,
  label {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  input,
  textarea,
  button {
    box-sizing: border-box;
    max-width: 100%;
    padding: 8px;
    color: inherit;
    background: transparent;
    border: 1px solid currentcolor;
    border-radius: 4px;
  }

  button {
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
    opacity: 0.6;
  }

  li {
    margin: 8px 0;
  }
}
</style>
