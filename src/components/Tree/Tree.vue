<script setup lang="ts">
/**
 * Tree：缩进 24/层 + 16px 展开箭头；选中 / 半选 / 展开三态；层级 ≤ 4。
 * 上下键在可见节点间漫游，左右键收起/展开，Enter 选中。
 * v-model:selectedKey（单选）、v-model:checkedKeys（勾选数组）、v-model:expandedKeys 均受控/非受控两用。
 */
import { computed, ref } from "vue";
import { cx } from "../../utils";
import Icon from "../Icon/Icon.vue";

export interface TreeNode {
  key: string;
  title: string;
  disabled?: boolean;
  children?: TreeNode[];
}

export interface TreeProps {
  data: TreeNode[];
  /** 勾选：父子联动，父级半选 */
  checkable?: boolean;
  /** 非受控初始值 */
  defaultSelectedKey?: string;
  defaultCheckedKeys?: string[];
  defaultExpandedKeys?: string[];
}

const props = withDefaults(defineProps<TreeProps>(), {
  checkable: false,
  defaultCheckedKeys: () => [],
  defaultExpandedKeys: () => [],
});
const emit = defineEmits<{
  select: [key: string];
  check: [keys: string[]];
  expand: [keys: string[]];
}>();

const selectedModel = defineModel<string>("selectedKey");
const checkedModel = defineModel<string[]>("checkedKeys");
const expandedModel = defineModel<string[]>("expandedKeys");

const innerSelected = ref<string | undefined>(props.defaultSelectedKey);
const innerChecked = ref<Set<string>>(new Set(props.defaultCheckedKeys));
const innerExpanded = ref<Set<string>>(new Set(props.defaultExpandedKeys));

const selected = computed(() => selectedModel.value ?? innerSelected.value);
const checked = computed<Set<string>>(() => (checkedModel.value !== undefined ? new Set(checkedModel.value) : innerChecked.value));
const expanded = computed<Set<string>>(() => (expandedModel.value !== undefined ? new Set(expandedModel.value) : innerExpanded.value));

/**
 * 勾选三态推导：叶子以 checked 集为准；父级「全选 = 子树叶子全勾」「半选 = 部分勾」。
 * 归一化：父级 key 出现在集合中视作其全部叶子勾选。
 */
function computeCheckStates(data: TreeNode[], raw: Set<string>) {
  const leafChecked = new Set<string>();
  const allChecked = new Set<string>();
  const half = new Set<string>();
  const collectLeaves = (node: TreeNode, out: Set<string>) => {
    if (node.children?.length) for (const c of node.children) collectLeaves(c, out);
    else out.add(node.key);
  };
  const walk = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.children?.length) {
        if (raw.has(node.key)) collectLeaves(node, leafChecked);
        else walk(node.children);
      } else if (raw.has(node.key)) {
        leafChecked.add(node.key);
      }
    }
  };
  walk(data);
  const walkStates = (nodes: TreeNode[]): { total: number; checked: number } => {
    let total = 0;
    let checkedCount = 0;
    for (const node of nodes) {
      if (node.children?.length) {
        const sub = walkStates(node.children);
        if (sub.total > 0 && sub.checked === sub.total) allChecked.add(node.key);
        else if (sub.checked > 0) half.add(node.key);
        total += sub.total;
        checkedCount += sub.checked;
      } else {
        total += 1;
        if (leafChecked.has(node.key)) checkedCount += 1;
      }
    }
    return { total, checked: checkedCount };
  };
  walkStates(data);
  return { leafChecked, allChecked, half };
}

const checkStates = computed(() => computeCheckStates(props.data, checked.value));
const leafChecked = computed(() => checkStates.value.leafChecked);
const allChecked = computed(() => checkStates.value.allChecked);
const halfChecked = computed(() => checkStates.value.half);

function setSelected(key: string) {
  if (selectedModel.value === undefined) innerSelected.value = key;
  else selectedModel.value = key;
  emit("select", key);
}

function setChecked(next: Set<string>) {
  const arr = [...next];
  if (checkedModel.value === undefined) innerChecked.value = new Set(next);
  else checkedModel.value = arr;
  emit("check", arr);
}

function setExpanded(next: Set<string>) {
  const arr = [...next];
  if (expandedModel.value === undefined) innerExpanded.value = new Set(next);
  else expandedModel.value = arr;
  emit("expand", arr);
}

interface FlatNode {
  node: TreeNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

/** 深度优先展平可见节点 */
const flat = computed<FlatNode[]>(() => {
  const out: FlatNode[] = [];
  const walk = (nodes: TreeNode[], depth: number) => {
    for (const node of nodes) {
      const hasChildren = Boolean(node.children?.length);
      const nodeExpanded = hasChildren && expanded.value.has(node.key);
      out.push({ node, depth, hasChildren, expanded: nodeExpanded });
      if (nodeExpanded) walk(node.children!, depth + 1);
    }
  };
  walk(props.data, 0);
  return out;
});

/** 收集节点子树内全部叶子 key（勾选联动用） */
function collectLeavesOf(node: TreeNode, out: string[]) {
  if (node.children?.length) for (const c of node.children) collectLeavesOf(c, out);
  else out.push(node.key);
}

/** 全量展开输出：叶子勾选集 + 全选父级，供受控消费方直接回传 */
function emitChecked(leaves: Set<string>): Set<string> {
  const full = new Set(leaves);
  for (const key of computeCheckStates(props.data, leaves).allChecked) full.add(key);
  return full;
}

function toggleCheck(node: TreeNode) {
  if (node.disabled) return;
  const leaves = new Set(leafChecked.value);
  if (node.children?.length) {
    const subtreeLeaves: string[] = [];
    collectLeavesOf(node, subtreeLeaves);
    const allOn = subtreeLeaves.every((k) => leaves.has(k));
    for (const k of subtreeLeaves) {
      if (allOn) leaves.delete(k);
      else leaves.add(k);
    }
  } else if (leaves.has(node.key)) {
    leaves.delete(node.key);
  } else {
    leaves.add(node.key);
  }
  setChecked(emitChecked(leaves));
}

function handleKeyDown(event: Event) {
  const kb = event as KeyboardEvent;
  const target = kb.target as HTMLElement;
  if (!target.hasAttribute("data-tree-key")) return;
  const index = flat.value.findIndex((f) => f.node.key === target.getAttribute("data-tree-key"));
  if (index < 0) return;
  const current = flat.value[index]!;
  const focusBy = (i: number) => {
    const clamped = Math.max(0, Math.min(flat.value.length - 1, i));
    // 焦点漫游只在本棵树内进行，避免多棵树同页时跨树跳焦点
    (kb.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-tree-key="${flat.value[clamped]!.node.key}"]`)?.focus();
  };
  if (kb.key === "ArrowDown") {
    kb.preventDefault();
    focusBy(index + 1);
  } else if (kb.key === "ArrowUp") {
    kb.preventDefault();
    focusBy(index - 1);
  } else if (kb.key === "ArrowRight") {
    kb.preventDefault();
    if (current.hasChildren && !current.expanded) setExpanded(new Set([...expanded.value, current.node.key]));
    else focusBy(index + 1);
  } else if (kb.key === "ArrowLeft") {
    kb.preventDefault();
    if (current.hasChildren && current.expanded) {
      setExpanded(new Set([...expanded.value].filter((k) => k !== current.node.key)));
    } else focusBy(index - 1);
  } else if (kb.key === "Enter" || kb.key === " ") {
    kb.preventDefault();
    if (props.checkable) toggleCheck(current.node);
    else if (!current.node.disabled) setSelected(current.node.key);
  }
}
</script>

<template>
  <ul role="tree" :class="cx('ax-tree', $attrs.class as string)" @keydown="handleKeyDown">
    <li
      v-for="{ node, depth, hasChildren, expanded: nodeExpanded } in flat"
      :key="node.key"
      role="treeitem"
      :aria-level="depth + 1"
      :aria-expanded="hasChildren ? nodeExpanded : undefined"
      :aria-selected="!props.checkable ? (selected === node.key || undefined) : undefined"
    >
      <div
        :data-tree-key="node.key"
        tabindex="0"
        :class="
          cx('ax-tree__row', {
            'ax-tree__row--selected': !props.checkable && selected === node.key,
            'ax-tree__row--disabled': node.disabled,
          })
        "
        :style="{ paddingLeft: `calc(var(--tree-indent) * ${depth} + var(--space-sm))` }"
        @click="props.checkable ? toggleCheck(node) : !node.disabled && setSelected(node.key)"
      >
        <button
          type="button"
          tabindex="-1"
          :aria-label="nodeExpanded ? `收起 ${node.title}` : `展开 ${node.title}`"
          :class="
            cx('ax-tree__arrow', {
              'ax-tree__arrow--expanded': nodeExpanded,
              'ax-tree__arrow--hidden': !hasChildren,
            })
          "
          @click.stop="
            () => {
              if (!hasChildren) return;
              if (nodeExpanded) setExpanded(new Set([...expanded].filter((k) => k !== node.key)));
              else setExpanded(new Set([...expanded, node.key]));
            }
          "
        >
          <Icon name="right" size="sm" />
        </button>
        <span
          v-if="props.checkable"
          role="checkbox"
          :aria-checked="checkStates.half.has(node.key) && !(node.children?.length ? allChecked.has(node.key) : leafChecked.has(node.key)) ? 'mixed' : (node.children?.length ? allChecked.has(node.key) : leafChecked.has(node.key))"
          :aria-disabled="node.disabled || undefined"
          :aria-label="`勾选 ${node.title}`"
          :class="
            cx('ax-tree__checkbox', {
              'ax-tree__checkbox--checked': node.children?.length ? allChecked.has(node.key) : leafChecked.has(node.key),
              'ax-tree__checkbox--half':
                !(node.children?.length ? allChecked.has(node.key) : leafChecked.has(node.key)) && halfChecked.has(node.key),
            })
          "
        />
        <span class="ax-tree__title">{{ node.title }}</span>
      </div>
    </li>
  </ul>
</template>
