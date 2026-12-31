/**
 * 通用组合式函数：方向键漫游。与具体组件无关，任何组件不得各自再实现一份。
 * （受控 / 非受控状态在 Vue 侧由 defineModel + 本地 ref 兜底承担，不再单独封装。）
 */
import { ref } from "vue";

export interface RovingFocusOptions {
  /** 容器内可漫游的项 */
  itemSelector: string;
  orientation?: "horizontal" | "vertical" | "both";
  /** both 方向时每行的项数，用于上下键 */
  columns?: number;
  /** 到头后是否循环，默认 true */
  loop?: boolean;
  /** 按首字母跳转到以该字符开头的项 */
  typeahead?: boolean;
  /** 焦点移到第 index 项时调用（用于同步选中状态） */
  onMove?: (index: number, item: HTMLElement) => void;
}

const DISABLED = "[disabled],[aria-disabled='true']";

/**
 * 方向键漫游（roving tabindex）：容器挂 @keydown，只有当前项 tabIndex=0，其余 -1。
 * ← → ↑ ↓ Home End 由本组合式函数处理；调用方只需在 onMove 里更新「当前项」。
 */
export function useRovingFocus(options: RovingFocusOptions) {
  const typed = ref({ buffer: "", at: 0 });

  function itemsOf(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLElement>(options.itemSelector)).filter(
      (el) => !el.matches(DISABLED),
    );
  }

  function focusItem(container: HTMLElement, index: number) {
    const item = itemsOf(container)[index];
    if (!item) return;
    item.focus();
    options.onMove?.(index, item);
  }

  function onKeyDown(event: Event) {
    const kbEvent = event as KeyboardEvent;
    const key = kbEvent.key;
    if (kbEvent.ctrlKey || kbEvent.metaKey || kbEvent.altKey) return;
    const container = event.currentTarget as HTMLElement;
    const items = itemsOf(container);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    const from = current === -1 ? 0 : current;
    const last = items.length - 1;
    const loop = options.loop ?? true;
    const orientation = options.orientation ?? "both";
    let next: number | null = null;

    const forward = ["ArrowRight", "ArrowDown"].includes(key)
      ? orientation === "vertical"
        ? key === "ArrowDown"
        : orientation === "horizontal"
          ? key === "ArrowRight"
          : true
      : false;
    const backward = ["ArrowLeft", "ArrowUp"].includes(key)
      ? orientation === "vertical"
        ? key === "ArrowUp"
        : orientation === "horizontal"
          ? key === "ArrowLeft"
          : true
      : false;

    if (forward || backward) {
      const step = orientation === "both" && (key === "ArrowDown" || key === "ArrowUp") ? options.columns ?? 1 : 1;
      const delta = forward ? step : -step;
      next = from + delta;
      if (next < 0) next = loop ? last + 1 + next : 0;
      else if (next > last) next = loop ? next - last - 1 : last;
    } else if (key === "Home") {
      next = 0;
    } else if (key === "End") {
      next = last;
    } else if (options.typeahead && key.length === 1 && key !== " ") {
      // 首字母跳转：从当前项之后开始找，含循环
      const now = Date.now();
      const state = typed.value;
      state.buffer = now - state.at < 800 ? state.buffer + key : key;
      state.at = now;
      const prefix = state.buffer.toLowerCase();
      for (let offset = 1; offset <= items.length; offset++) {
        const candidate = (from + offset) % items.length;
        if ((items[candidate].textContent ?? "").trim().toLowerCase().startsWith(prefix)) {
          next = candidate;
          break;
        }
      }
      if (next !== null) {
        event.preventDefault();
        focusItem(container, next);
      }
      return;
    }

    if (next === null) return;
    event.preventDefault();
    focusItem(container, next);
  }

  return { onKeyDown, focusItem };
}
