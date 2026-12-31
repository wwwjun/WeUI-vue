<script setup lang="ts">
/**
 * Table：表头 12px 大写；行高 64 / 48；数字右对齐等宽；无斑马纹与竖线，悬停 surface-muted；
 * 可排序 th[aria-sort]；空态保留表头；固定列 sticky + 渐隐遮罩；树数据缩进 24/层 + aria-expanded；
 * 行数 > 100 虚拟滚动（行高恒定）；列设置（显示 / 顺序）持久化，变更经 settingsChange 提示。
 * v-model:selectedKeys 受控/非受控两用。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { cx } from "../../utils";
import Icon from "../Icon/Icon.vue";
import Skeleton from "../Skeleton/Skeleton.vue";
import Dropdown from "../Dropdown/Dropdown.vue";

export interface TableColumn {
  key: string;
  title: string;
  /** 数字列右对齐等宽 */
  align?: "left" | "right";
  /** 建议列宽（px 数字），随列设置持久化顺序仅顺序参与 */
  width?: number;
  /** 固定列：sticky + 渐隐遮罩 */
  fixed?: "left" | "right";
  /** 可排序：点击表头切换升 / 降 / 不排 */
  sorter?: (a: Record<string, unknown>, b: Record<string, unknown>) => number;
}

export interface TableRowData {
  key: string;
  children?: TableRowData[];
  [field: string]: unknown;
}

export interface TableProps {
  columns: TableColumn[];
  data: TableRowData[];
  /** 默认按 data.key */
  rowKey?: (row: TableRowData) => string;
  /** 行可选（首列勾选框，半选联动） */
  selectable?: boolean;
  size?: "lg" | "md";
  loading?: boolean;
  emptyText?: string;
  /** 列设置持久化（显示 / 顺序），存 localStorage */
  settingsKey?: string;
  /** 非受控初始选中 keys */
  defaultSelectedKeys?: string[];
}

const props = withDefaults(defineProps<TableProps>(), {
  rowKey: (row: TableRowData) => String(row.key),
  selectable: false,
  size: "lg" as const,
  loading: false,
  emptyText: "暂无数据",
  defaultSelectedKeys: () => [],
});

const emit = defineEmits<{
  selectedKeysChange: [keys: string[]];
  settingsChange: [note: string];
}>();

const selectedModel = defineModel<string[]>("selectedKeys");

const VIRTUAL_THRESHOLD = 100;
const DEFAULT_ROW_H = 64;
const COMPACT_ROW_H = 48;
const INDENT = 24;

const innerSelected = ref<Set<string>>(new Set(props.defaultSelectedKeys));
const selected = computed<Set<string>>(() => (selectedModel.value !== undefined ? new Set(selectedModel.value) : innerSelected.value));

function setSelect(next: Set<string>) {
  const arr = [...next];
  if (selectedModel.value === undefined) innerSelected.value = new Set(next);
  else selectedModel.value = arr;
  emit("selectedKeysChange", arr);
}

const sortKey = ref<string | null>(null);
const sortDir = ref<"asc" | "desc" | null>(null);
const expanded = ref<Set<string>>(new Set());
const scrollTop = ref(0);
const viewportH = ref(0);
const tableRef = ref<HTMLTableElement | null>(null);
/** 固定列 sticky 偏移：渲染后按表头实际宽度测量（列宽由内容决定，无法用常量公式） */
const fixedOffsets = ref<{ left: Record<string, number>; right: Record<string, number> }>({ left: {}, right: {} });

interface ColumnSettings {
  order: string[];
  hidden: string[];
}

function loadSettings(settingsKey: string, columns: TableColumn[]): ColumnSettings {
  try {
    const raw = localStorage.getItem(`ax-table:${settingsKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ColumnSettings>;
      const order = (parsed.order ?? []).filter((k) => columns.some((c) => c.key === k));
      // 新增列补到末尾
      for (const c of columns) if (!order.includes(c.key)) order.push(c.key);
      return { order, hidden: (parsed.hidden ?? []).filter((k) => columns.some((c) => c.key === k)) };
    }
  } catch {
    /* 损坏的持久化数据按无设置处理 */
  }
  return { order: columns.map((c) => c.key), hidden: [] };
}

// 列设置（持久化）
const settings = ref<ColumnSettings>(
  props.settingsKey ? loadSettings(props.settingsKey, props.columns) : { order: props.columns.map((c) => c.key), hidden: [] },
);
watch(
  [() => props.settingsKey, settings],
  () => {
    if (!props.settingsKey) return;
    localStorage.setItem(`ax-table:${props.settingsKey}`, JSON.stringify(settings.value));
  },
  { deep: true },
);

const orderedColumns = computed(() => {
  const byKey = new Map(props.columns.map((c) => [c.key, c] as const));
  return settings.value.order
    .map((k) => byKey.get(k)!)
    .filter(Boolean)
    .filter((c) => !settings.value.hidden.includes(c.key));
});

const sortedRows = computed(() => {
  if (!sortKey.value || !sortDir.value) return props.data;
  const column = props.columns.find((c) => c.key === sortKey.value);
  if (!column?.sorter) return props.data;
  const sorted = [...props.data].sort(column.sorter);
  return sortDir.value === "desc" ? sorted.reverse() : sorted;
});

interface FlatRow {
  row: TableRowData;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

/** 深度 ≤ 3 的展平（缩进 24/层，规范层级 ≤ 3） */
function flattenRows(rows: TableRowData[], expandedSet: Set<string>, depth = 0, out: FlatRow[] = []): FlatRow[] {
  if (depth > 3) return out;
  for (const row of rows) {
    const hasChildren = Boolean(row.children?.length);
    out.push({ row, depth, hasChildren, expanded: hasChildren && expandedSet.has(row.key) });
    if (hasChildren && expandedSet.has(row.key)) flattenRows(row.children!, expandedSet, depth + 1, out);
  }
  return out;
}

const flatRows = computed(() => flattenRows(sortedRows.value, expanded.value));

// 虚拟滚动：>100 行启用，行高恒定
const rowH = computed(() => (props.size === "lg" ? DEFAULT_ROW_H : COMPACT_ROW_H));
const virtual = computed(() => flatRows.value.length > VIRTUAL_THRESHOLD);
const overscan = 6;
const start = computed(() =>
  virtual.value ? Math.max(0, Math.floor(scrollTop.value / rowH.value) - overscan) : 0,
);
const end = computed(() =>
  virtual.value
    ? Math.min(flatRows.value.length, Math.ceil((scrollTop.value + Math.max(viewportH.value, 600)) / rowH.value) + overscan)
    : flatRows.value.length,
);
const visibleRows = computed(() => flatRows.value.slice(start.value, end.value));

function toggleSort(column: TableColumn) {
  if (!column.sorter) return;
  if (sortKey.value !== column.key) {
    sortKey.value = column.key;
    sortDir.value = "asc";
  } else if (sortDir.value === "asc") {
    sortDir.value = "desc";
  } else {
    sortKey.value = null;
    sortDir.value = null;
  }
}

function toggleExpand(key: string) {
  const next = new Set(expanded.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expanded.value = next;
}

/** 全选按「当前可见顶层行」的整棵子树计 */
const leafKeys = computed(() => {
  const out: string[] = [];
  const walk = (rows: TableRowData[]) => {
    for (const row of rows) {
      if (row.children?.length) walk(row.children);
      else out.push(props.rowKey(row));
    }
  };
  walk(sortedRows.value);
  return out;
});

const selectedLeafCount = computed(() => leafKeys.value.filter((k) => selected.value.has(k)).length);
const allSelected = computed(() => leafKeys.value.length > 0 && selectedLeafCount.value === leafKeys.value.length);
const someSelected = computed(() => selectedLeafCount.value > 0 && !allSelected.value);

function toggleAll() {
  const next = new Set(selected.value);
  if (allSelected.value) for (const k of leafKeys.value) next.delete(k);
  else for (const k of leafKeys.value) next.add(k);
  setSelect(next);
}

function toggleRow(row: TableRowData) {
  const next = new Set(selected.value);
  const subtree: string[] = [];
  const walk = (r: TableRowData) => {
    if (r.children?.length) r.children.forEach(walk);
    else subtree.push(props.rowKey(r));
  };
  walk(row);
  const allIn = subtree.every((k) => next.has(k));
  for (const k of subtree) {
    if (allIn) next.delete(k);
    else next.add(k);
  }
  setSelect(next);
}

function rowCheckState(row: TableRowData): boolean | "mixed" {
  const subs: string[] = [];
  const walk = (r: TableRowData) => {
    if (r.children?.length) r.children.forEach(walk);
    else subs.push(props.rowKey(r));
  };
  walk(row);
  const n = subs.filter((k) => selected.value.has(k)).length;
  return n === 0 ? false : n === subs.length ? true : "mixed";
}

function ariaSort(key: string) {
  if (sortKey.value !== key) return undefined;
  return sortDir.value === "asc" ? "ascending" : "descending";
}

const hasFixed = computed(() => orderedColumns.value.some((c) => c.fixed));

// 固定列偏移：从表头实际盒宽逐列累加（支持任意个左/右固定列；列宽随内容与视口变化，用 ResizeObserver 重算）
let fixedObserver: ResizeObserver | undefined;
function computeFixedOffsets() {
  const table = tableRef.value;
  if (!hasFixed.value || !table) return;
  const sameMap = (a: Record<string, number>, b: Record<string, number>) => {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
  };
  const cells = Array.from(table.tHead?.rows?.[0]?.cells ?? []);
  const left: Record<string, number> = {};
  const right: Record<string, number> = {};
  let acc = 0;
  for (const cell of cells) {
    const key = cell.dataset.col;
    if (!key) continue;
    if (cell.classList.contains("ax-table__th--fixed-left") || cell.classList.contains("ax-table__check-cell--fixed")) {
      left[key] = acc;
      acc += cell.offsetWidth;
    }
  }
  acc = 0;
  for (let i = cells.length - 1; i >= 0; i--) {
    const key = cells[i].dataset.col;
    if (!key) continue;
    if (cells[i].classList.contains("ax-table__th--fixed-right")) {
      right[key] = acc;
      acc += cells[i].offsetWidth;
    }
  }
  const prev = fixedOffsets.value;
  if (!(sameMap(prev.left, left) && sameMap(prev.right, right))) fixedOffsets.value = { left, right };
}

onMounted(() => {
  computeFixedOffsets();
  // jsdom 等测试环境无 ResizeObserver：只做挂载时一次测量
  if (typeof ResizeObserver === "undefined") return;
  fixedObserver = new ResizeObserver(computeFixedOffsets);
  fixedObserver.observe(tableRef.value!);
});

watch([hasFixed, orderedColumns, () => props.selectable], computeFixedOffsets, { flush: "post" });

onBeforeUnmount(() => fixedObserver?.disconnect());

function fixedStyleFor(column: TableColumn, dir: "left" | "right") {
  const value = fixedOffsets.value[dir][column.key];
  return value === undefined ? undefined : { [dir]: `${value}px` };
}

/** 列设置下拉：菜单按持久化顺序列出全部列（含已隐藏，否则隐藏后无法恢复） */
const settingsItems = computed(() =>
  settings.value.order
    .map((key) => {
      const column = props.columns.find((c) => c.key === key);
      if (!column) return null;
      const hidden = settings.value.hidden.includes(key);
      return { key, label: column.title, icon: hidden ? undefined : "check" };
    })
    .filter(Boolean) as { key: string; label: string; icon?: string }[],
);

function onSettingsSelect(key: string) {
  const nextHidden = settings.value.hidden.includes(key)
    ? settings.value.hidden.filter((k) => k !== key)
    : [...settings.value.hidden, key];
  settings.value = { ...settings.value, hidden: nextHidden };
  emit(
    "settingsChange",
    `列「${props.columns.find((c) => c.key === key)?.title ?? key}」已${nextHidden.includes(key) ? "隐藏" : "显示"}`,
  );
}

function onScroll(event: Event) {
  if (!virtual.value) return;
  const el = event.currentTarget as HTMLElement;
  scrollTop.value = el.scrollTop;
  viewportH.value = el.clientHeight;
}
</script>

<template>
  <div :class="cx('ax-table-wrap', $attrs.class as string)">
    <div v-if="props.settingsKey !== undefined" class="ax-table__toolbar">
      <Dropdown :items="settingsItems" @select="onSettingsSelect">
        <template #trigger="{ open: triggerOpen, toggle }">
          <button type="button" class="ax-table__settings" aria-label="列设置" :aria-expanded="triggerOpen" @click="toggle">
            <Icon name="down" size="sm" aria-hidden="true" />
            列设置
          </button>
        </template>
      </Dropdown>
    </div>
    <div :class="cx('ax-table__scroll', virtual && 'ax-table__scroll--virtual')" @scroll="onScroll">
      <table
        ref="tableRef"
        :class="
          cx('ax-table', `ax-table--${props.size}`, {
            'ax-table--virtual': virtual,
            'ax-table--fixed': hasFixed,
          })
        "
      >
        <thead>
          <tr>
            <th
              v-if="props.selectable"
              scope="col"
              aria-label="全选"
              data-col="__check__"
              :class="cx('ax-table__check-cell', hasFixed && 'ax-table__check-cell--fixed')"
            >
              <button
                type="button"
                role="checkbox"
                :aria-checked="someSelected ? 'mixed' : allSelected"
                aria-label="全选"
                :class="
                  cx('ax-table__check', {
                    'ax-table__check--on': allSelected,
                    'ax-table__check--half': someSelected,
                  })
                "
                @click="toggleAll"
              />
            </th>
            <th
              v-for="column in orderedColumns"
              :key="column.key"
              scope="col"
              :data-col="column.key"
              :aria-sort="ariaSort(column.key)"
              :class="
                cx('ax-table__th', {
                  'ax-table__th--sortable': Boolean(column.sorter),
                  'ax-table__th--right': column.align === 'right',
                  'ax-table__th--fixed': Boolean(column.fixed),
                  'ax-table__th--fixed-left': column.fixed === 'left',
                  'ax-table__th--fixed-right': column.fixed === 'right',
                })
              "
              :style="column.fixed ? fixedStyleFor(column, column.fixed) : undefined"
            >
              <button v-if="column.sorter" type="button" class="ax-table__sort" @click="toggleSort(column)">
                {{ column.title }}
                <span aria-hidden="true" :class="cx('ax-table__arrows', { 'ax-table__arrows--on': sortKey === column.key })">
                  <Icon name="sort" />
                </span>
              </button>
              <template v-else>{{ column.title }}</template>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="props.loading">
            <td :colspan="orderedColumns.length + (props.selectable ? 1 : 0)">
              <Skeleton :lines="3" />
            </td>
          </tr>
          <tr v-else-if="flatRows.length === 0" class="ax-table__empty-row">
            <!-- 空态保留表头 -->
            <td :colspan="orderedColumns.length + (props.selectable ? 1 : 0)" class="ax-table__empty">
              {{ props.emptyText }}
            </td>
          </tr>
          <template v-else>
            <tr v-if="virtual && start > 0" aria-hidden="true" :style="{ height: `${start * rowH}px` }">
              <td :colspan="orderedColumns.length + (props.selectable ? 1 : 0)" />
            </tr>
            <tr v-for="{ row, depth, hasChildren, expanded: rowExpanded } in visibleRows" :key="props.rowKey(row)" class="ax-table__row">
              <td
                v-if="props.selectable"
                data-col="__check__"
                :class="cx('ax-table__check-cell', hasFixed && 'ax-table__check-cell--fixed')"
              >
                <button
                  type="button"
                  role="checkbox"
                  :aria-checked="row.children?.length ? rowCheckState(row) : selected.has(props.rowKey(row))"
                  :aria-label="`选择 ${String(row.title ?? props.rowKey(row))}`"
                  :class="cx('ax-table__check', { 'ax-table__check--on': !row.children?.length && selected.has(props.rowKey(row)) })"
                  @click="toggleRow(row)"
                />
              </td>
              <td
                v-for="(column, colIndex) in orderedColumns"
                :key="column.key"
                :data-col="column.key"
                :class="
                  cx('ax-table__td', {
                    'ax-table__td--right': column.align === 'right',
                    'ax-table__td--fixed': Boolean(column.fixed),
                    'ax-table__td--fixed-left': column.fixed === 'left',
                    'ax-table__td--fixed-right': column.fixed === 'right',
                  })
                "
                :style="column.fixed ? fixedStyleFor(column, column.fixed) : undefined"
              >
                <span
                  v-if="colIndex === 0"
                  :style="{ display: 'inline-block', width: `${INDENT * depth}px` }"
                  aria-hidden="true"
                />
                <button
                  v-if="colIndex === 0 && hasChildren"
                  type="button"
                  class="ax-table__expand"
                  :aria-expanded="rowExpanded"
                  :aria-label="rowExpanded ? `收起 ${String(row.title ?? props.rowKey(row))}` : `展开 ${String(row.title ?? props.rowKey(row))}`"
                  @click="toggleExpand(props.rowKey(row))"
                >
                  <Icon name="right" size="sm" aria-hidden="true" />
                </button>
                <span :class="cx({ 'ax-table__num': column.align === 'right' })">
                  {{ String(row[column.key] ?? "") }}
                </span>
              </td>
            </tr>
            <tr v-if="virtual && end < flatRows.length" aria-hidden="true" :style="{ height: `${(flatRows.length - end) * rowH}px` }">
              <td :colspan="orderedColumns.length + (props.selectable ? 1 : 0)" />
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
