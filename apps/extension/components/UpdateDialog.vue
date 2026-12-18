<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import type { AppRelease } from '../../../packages/contracts/src/updates.js';

const props = defineProps<{
  release: AppRelease;
  current: string;
  direct: boolean;
  busy: boolean;
  automatic: boolean;
  error: string;
  download: () => boolean | undefined;
}>();
defineEmits<{ automatic: [event: Event] }>();

const dialog = ref<HTMLDialogElement>();
const key = 'coursewatch-update:' + props.release.version;
const day = 24 * 60 * 60 * 1000;
let timer: number | undefined;

// 只识别标题和列表前缀，正文交给 Vue 转义，不执行远端 HTML。
const lines = computed(() => props.release.notes.split(/\r?\n/).map(line => line.trim())
  .filter(line => line && line !== '# CourseWatch ' + props.release.version)
  .map(line => ({
    heading: /^#{1,6} /.test(line),
    text: line.replace(/^#{1,6} /, '').replace(/^[-*] /, '• '),
  })));

function remind(delay: number) {
  timer = window.setTimeout(() => dialog.value?.showModal(), delay);
}

function dismiss(skip = false) {
  dialog.value?.close();
  // 系统 WebView 禁用本地存储时，仍可关闭弹窗并在本次会话内延后。
  try { localStorage.setItem(key, skip ? 'skip' : String(Date.now() + day)); } catch {}
  if (!skip) remind(day);
}

onMounted(() => {
  let saved: string | null = null;
  try { saved = localStorage.getItem(key); } catch {}
  if (saved === 'skip') return;
  const remaining = Number(saved) - Date.now();
  if (remaining > 0) remind(Math.min(day, remaining));
  else dialog.value?.showModal();
});
onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <dialog ref="dialog" class="release" aria-labelledby="release-title" @cancel.prevent="dismiss()">
    <div class="intro">
      <img src="/coursewatch.png" alt="" width="56" height="56" />
      <div>
        <h2 id="release-title">CourseWatch 有新版本可用</h2>
        <p>当前版本 {{ current }}，可更新到 {{ release.version }}{{ release.prerelease ? '（测试版）' : '' }}。{{ direct ? '下载后请退出应用并手动安装。' : '暂无匹配的安装包，可查看发布页。' }}</p>
      </div>
    </div>
    <section tabindex="0" aria-label="更新说明" class="notes">
      <h3>CourseWatch {{ release.version }}</h3>
      <p v-for="(line, i) in lines" :key="i" :class="{ heading: line.heading }">{{ line.text }}</p>
      <p v-if="!lines.length">此版本未提供更新说明。</p>
    </section>
    <label><input type="checkbox" :checked="automatic" :disabled="busy" @change="$emit('automatic', $event)" />自动检查更新</label>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="actions">
      <button type="button" @click="dismiss(true)">跳过此版本</button>
      <button type="button" autofocus title="24 小时后提醒" @click="dismiss()">稍后提醒我</button>
      <button type="button" class="primary" @click="download() && dismiss()">{{ direct ? '下载更新' : '查看发布页' }}</button>
    </div>
  </dialog>
</template>

<style scoped>
.release {
  box-sizing: border-box;
  width: min(556px, 100vw - 24px);
  max-width: none;
  max-height: calc(100dvh - 24px);
  margin: auto;
  padding: 22px;
  border: 1px solid #8886;
  border-radius: 16px;
  box-shadow: 0 18px 60px #0004;
  text-align: left;
  background: #f5f5f7;
  color: #242427;
  font: 14px/1.55 system-ui, sans-serif;
  overflow-wrap: anywhere;
}
:global(html[data-appearance="dark"] .release),
:global(.app.dark .release) { background: #323031; color: #f4f3f4; color-scheme: dark; }
.release::backdrop { background: #11131a52; }
.intro, .actions, .release label { display: flex; align-items: center; gap: 12px; }
.release h2, .release h3 { margin: 0; font-size: 17px; line-height: 1.35; }
.release p { margin: 6px 0 0; font: inherit; color: inherit; }
.notes {
  margin: 18px 0 12px;
  height: clamp(116px, 34dvh, 248px);
  overflow: auto;
  overscroll-behavior: contain;
  background: #80808012;
  border: 1px solid #8885;
  border-radius: 8px;
  padding: 12px;
}
.notes .heading { margin-top: 14px; font-weight: 700; }
.release label { gap: 7px; cursor: pointer; }
.release input { width: 16px; height: 16px; margin: 0; accent-color: #1265cf; }
.actions { margin-top: 12px; }
.actions button {
  min-height: 36px;
  padding: 6px 16px;
  border: 1px solid #8884;
  border-radius: 8px;
  background: #8883;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.actions button:first-child { margin-right: auto; }
.actions .primary { background: #1265cf; color: white; }
.actions button:hover { filter: brightness(1.1); }
@media (max-width: 500px) {
  .release { padding: 14px; }
  .intro img { width: 40px; height: 40px; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .actions button { width: 100%; min-height: 44px; padding: 6px 2px; }
  .primary { grid-column: 1 / -1; }
}
</style>
