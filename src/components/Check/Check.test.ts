import { render, screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { defineComponent, h, ref } from "vue";
import { describe, expect, it } from "vitest";
import Checkbox from "./Checkbox.vue";
import Radio from "./Radio.vue";
import CheckGroup from "./CheckGroup.vue";

const RadioHost = defineComponent({
  setup() {
    const picked = ref<string | number | boolean>("a");
    return () =>
      h(CheckGroup, { label: "选择" }, () => [
        h(
          Radio,
          {
            value: "a",
            modelValue: picked.value,
            "onUpdate:modelValue": (v: string | number | boolean | undefined) => (picked.value = v ?? ""),
          },
          () => "选项一",
        ),
        h(
          Radio,
          {
            value: "b",
            modelValue: picked.value,
            "onUpdate:modelValue": (v: string | number | boolean | undefined) => (picked.value = v ?? ""),
          },
          () => "选项二",
        ),
      ]);
  },
});

const CheckboxHost = defineComponent({
  setup() {
    const checked = ref(false);
    return () =>
      h(
        Checkbox,
        { modelValue: checked.value, "onUpdate:modelValue": (v: boolean | undefined) => (checked.value = Boolean(v)) },
        () => "同意条款",
      );
  },
});

describe("Checkbox", () => {
  it("原生 input 即可见控件，整行 label 可点", () => {
    render(CheckboxHost);
    const input = screen.getByRole("checkbox", { name: "同意条款" });
    expect(input).toBeInTheDocument();
    expect(input.closest("label")).toHaveClass("ax-check", "ax-check--checkbox");
    expect(input.closest("label")!.querySelector(".ax-check__label")).toHaveTextContent("同意条款");
  });

  it("点击切换并同步 v-model", async () => {
    render(CheckboxHost);
    const input = screen.getByRole("checkbox");
    expect(input).not.toBeChecked();
    await userEvent.click(input);
    expect(input).toBeChecked();
    await userEvent.click(input);
    expect(input).not.toBeChecked();
  });

  it("indeterminate 通过原生属性暴露给辅助技术", () => {
    render(Checkbox, { props: { indeterminate: true }, attrs: { "aria-label": "全选" } });
    const input = screen.getByRole("checkbox") as HTMLInputElement;
    expect(input.indeterminate).toBe(true);
  });
});

describe("Radio", () => {
  it("同一 v-model 的单选项为互斥的一组", async () => {
    render(RadioHost);
    const first = screen.getByRole("radio", { name: "选项一" });
    const second = screen.getByRole("radio", { name: "选项二" });
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();
    await userEvent.click(second);
    expect(second).toBeChecked();
    expect(first).not.toBeChecked();
  });
});

describe("CheckGroup", () => {
  it("role=group + 字符串 label 走 aria-label", () => {
    render(CheckGroup, { attrs: { label: "订阅方式" } });
    expect(screen.getByRole("group", { name: "订阅方式" })).toBeInTheDocument();
  });

  it("竖排修饰类", () => {
    render(CheckGroup, { attrs: { label: "分组" }, props: { orientation: "vertical" } });
    expect(screen.getByRole("group")).toHaveClass("ax-check-group--vertical");
  });

  it("非字符串 label 走隐藏 span + aria-labelledby", () => {
    render(CheckGroup, { slots: { label: "复杂名称" } });
    const group = screen.getByRole("group");
    const labelledBy = group.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toHaveTextContent("复杂名称");
  });
});
