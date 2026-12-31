import { render, screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { defineComponent, h, ref } from "vue";
import { describe, expect, it } from "vitest";
import Switch from "./Switch.vue";

const Host = defineComponent({
  setup() {
    const on = ref(false);
    return () =>
      h(
        Switch,
        { modelValue: on.value, "onUpdate:modelValue": (v: boolean | undefined) => (on.value = Boolean(v)) },
        () => "通知推送",
      );
  },
});

describe("Switch", () => {
  it("原生 checkbox + role=switch，可访问名称来自可见标签", () => {
    render(Switch, { slots: { default: "通知推送" } });
    const sw = screen.getByRole("switch", { name: "通知推送" });
    expect(sw).toHaveClass("ax-switch__input");
    expect(sw).not.toBeChecked();
  });

  it("点击切换并同步 v-model", async () => {
    render(Host);
    const sw = screen.getByRole("switch");
    await userEvent.click(sw);
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    expect(sw).not.toBeChecked();
  });

  it("带文字时轨道宽度自适应较长一侧", () => {
    render(Switch, {
      props: { onText: "开启", offText: "关闭" },
      slots: { default: "开关" },
    });
    expect(screen.getByRole("switch")).toBeInTheDocument();
    const track = document.querySelector(".ax-switch__track")!;
    expect(track).toHaveClass("ax-switch__track--text");
    expect(track.querySelector(".ax-switch__text--on")).toHaveTextContent("开启");
    expect(track.querySelector(".ax-switch__text--off")).toHaveTextContent("关闭");
  });
});
