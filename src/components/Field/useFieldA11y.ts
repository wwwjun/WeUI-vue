import { computed, toValue, useId } from "vue";
import type { MaybeRefOrGetter } from "vue";

export interface FieldIds {
  helperId: string;
  errorId: string;
  countId: string;
}

export interface FieldA11y {
  helperId: string;
  errorId: string;
  countId: string;
  invalid: boolean;
  describedBy: string | undefined;
}

/**
 * useFieldA11y · 输入类组件共用：生成帮助 / 错误 / 计数三个文案节点的 id，
 * 并算出控件需要的 aria-invalid 与 aria-describedby。
 * error / helperText / over 支持值或 getter，保持响应式。
 */
export function useFieldA11y(options: {
  error: MaybeRefOrGetter<unknown>;
  helperText: MaybeRefOrGetter<unknown>;
  over: MaybeRefOrGetter<boolean>;
  /** 使用方额外传入的 aria-describedby，原样保留 */
  extraDescribedBy?: MaybeRefOrGetter<string | undefined>;
}) {
  const helperId = useId();
  const errorId = useId();
  const countId = useId();

  const a11y = computed<FieldA11y>(() => {
    const hasError = Boolean(toValue(options.error));
    const describedBy =
      [
        hasError && errorId,
        !hasError && Boolean(toValue(options.helperText)) && helperId,
        toValue(options.over) && countId,
        toValue(options.extraDescribedBy),
      ]
        .filter(Boolean)
        .join(" ") || undefined;
    return {
      helperId,
      errorId,
      countId,
      invalid: hasError || toValue(options.over),
      describedBy,
    };
  });

  return a11y;
}
