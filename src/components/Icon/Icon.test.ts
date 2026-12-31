import { render, screen } from "@testing-library/vue";
import { describe, expect, it } from "vitest";
import Icon from "./Icon.vue";
import { PATHS } from "./Icon.vue";

describe("Icon", () => {
  it("24 网格 SVG，默认 md 档、对辅助技术隐藏", () => {
    render(Icon, { props: { name: "down" } });
    const svg = document.querySelector("svg.ax-icon")!;
    expect(svg).toHaveClass("ax-icon--md");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.getAttribute("role")).toBeNull();
  });

  it("每个绘制指令一条 path（vector-effect 保证任何尺寸下 1px 描边）", () => {
    render(Icon, { props: { name: "close" } });
    const paths = document.querySelectorAll("svg.ax-icon path");
    expect(paths).toHaveLength(PATHS.close.length);
    for (const p of paths) {
      expect(p.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    }
  });

  it("F 前缀指令渲染为实心圆点（填充而非描边）", () => {
    render(Icon, { props: { name: "more" } });
    const dots = document.querySelectorAll("svg.ax-icon circle");
    expect(dots).toHaveLength(PATHS.more.length);
    for (const c of dots) {
      expect(c.getAttribute("fill")).toBe("currentColor");
      expect(c.getAttribute("stroke")).toBe("none");
    }
  });

  it("sm / lg 档", () => {
    render(Icon, { props: { name: "check", size: "sm" } });
    expect(document.querySelector("svg.ax-icon")).toHaveClass("ax-icon--sm");
  });

  it("提供 aria-label 时成为带名称的图像", () => {
    render(Icon, { props: { name: "search" }, attrs: { "aria-label": "搜索" } });
    const svg = screen.getByRole("img", { name: "搜索" });
    expect(svg).not.toHaveAttribute("aria-hidden");
  });
});
