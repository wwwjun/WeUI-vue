import { render, screen } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { defineComponent, h, ref, nextTick } from "vue";
import { describe, expect, it } from "vitest";
import Input from "./Input.vue";

/** 带 v-model 的包装组件，用于验证受控用法 */
const Host = defineComponent({
  props: { initial: { type: String, default: "" }, inputProps: { type: Object, default: () => ({}) } },
  setup(props, { slots }) {
    const value = ref(props.initial);
    return () =>
      h(
        Input,
        {
          modelValue: value.value,
          "onUpdate:modelValue": (v: string | undefined) => (value.value = v ?? ""),
          ...props.inputProps,
        },
        slots,
      );
  },
});

describe("Input", () => {
  it("默认下划线形态、md 档", () => {
    render(Input);
    const input = screen.getByRole("textbox");
    expect(input).toHaveClass("ax-input", "ax-input--md");
    expect(input.closest(".ax-input-wrap")).toHaveClass("ax-input-wrap--md");
    expect(input.closest(".ax-input-wrap")).not.toHaveClass("ax-input-wrap--contained");
  });

  it("contained 方框形态", () => {
    render(Input, { props: { variant: "contained", size: "sm" } });
    const input = screen.getByRole("textbox");
    expect(input).toHaveClass("ax-input--contained", "ax-input--sm");
    expect(input.closest(".ax-input-wrap")).toHaveClass("ax-input-wrap--contained", "ax-input-wrap--sm");
  });

  it("无 label / 错误 / 帮助 / 计数时只渲染控件本身", () => {
    render(Input);
    expect(document.querySelector(".ax-field")).toBeNull();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("label 插槽与输入框以 label[for] 关联", () => {
    render(Input, { slots: { label: "姓名" } });
    expect(screen.getByLabelText("姓名")).toBeInTheDocument();
  });

  it("v-model：输入同步到绑定值", async () => {
    render(Host, { props: { inputProps: { "aria-label": "姓名" } } });
    await userEvent.type(screen.getByRole("textbox"), "张三");
    expect(screen.getByRole("textbox")).toHaveValue("张三");
  });

  it("非受控 defaultValue 初始显示，输入后跟随", async () => {
    render(Input, { props: { defaultValue: "预填" }, attrs: { "aria-label": "输入" } });
    expect(screen.getByRole("textbox")).toHaveValue("预填");
    await userEvent.type(screen.getByRole("textbox"), "追加");
    expect(screen.getByRole("textbox")).toHaveValue("预填追加");
  });

  it("showCount：显示「已输入 / maxLength」，超限转 danger 并进入错误态", async () => {
    render(Input, {
      props: { showCount: true, maxLength: 3 },
      attrs: { "aria-label": "计数" },
      slots: { label: "标题" },
    });
    expect(screen.getByText("0 / 3")).toBeInTheDocument();
    const input = screen.getByRole("textbox");
    // showCount 时不做原生截断，超限后的错误态才可见
    await userEvent.type(input, "abcd");
    expect(input).toHaveValue("abcd");
    const count = screen.getByText("4 / 3");
    expect(count).toHaveClass("is-over");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toContain(count.id);
  });

  it("error 插槽：danger 文案 + aria-invalid + aria-describedby 指向文案", () => {
    render(Input, {
      slots: { label: "邮箱", error: "格式不正确" },
    });
    const input = screen.getByLabelText("邮箱");
    const message = screen.getByText("格式不正确");
    expect(message).toHaveClass("ax-field__message--error");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toContain(message.id);
  });

  it("helperText 插槽：非错误态文案", () => {
    render(Input, { slots: { label: "昵称", helperText: "2-16 个字符" } });
    const input = screen.getByLabelText("昵称");
    const helper = screen.getByText("2-16 个字符");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input.getAttribute("aria-describedby")).toContain(helper.id);
  });

  it("前缀图标参与布局并隐藏播报；后缀保持可交互", () => {
    render(Input, {
      slots: {
        prefix: "<svg />",
        suffix: "<button>清空</button>",
        default: "",
      },
    });
    const wrap = screen.getByRole("textbox").closest(".ax-input-wrap")!;
    expect(wrap.querySelector(".ax-input__affix--start")).toHaveAttribute("aria-hidden", "true");
    const end = wrap.querySelector(".ax-input__affix--end")!;
    expect(end).not.toHaveAttribute("aria-hidden");
    expect(end.querySelector("button")).toBeInTheDocument();
  });

  it("使用方传入的 id 优先于自动生成的 id", () => {
    render(Input, { attrs: { id: "my-input" }, slots: { label: "标签" } });
    expect(screen.getByLabelText("标签")).toHaveAttribute("id", "my-input");
  });

  it("受控输入：每次击键触发 update:modelValue 并带当前完整值", async () => {
    const log: string[] = [];
    const Controlled = defineComponent({
      setup() {
        return () => h(Input, { modelValue: "宋", "onUpdate:modelValue": (v: string | undefined) => log.push(v ?? "") });
      },
    });
    render(Controlled);
    const input = screen.getByRole("textbox") as HTMLInputElement;
    await userEvent.type(input, "代");
    // 每次击键都回调并带当前完整值
    expect(log).toEqual(["宋代"]);
    await nextTick();
    // defineModel 按框架语义乐观更新显示（父级不回写时本地值跟随）
    expect(input.value).toBe("宋代");
  });
});
