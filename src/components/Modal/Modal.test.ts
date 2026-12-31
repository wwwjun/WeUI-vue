import { render, screen, fireEvent } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Modal from "./Modal.vue";
import Drawer from "../Drawer/Drawer.vue";

const ModalHost = {
  props: ["confirm", "danger", "okText", "cancelText"],
  emits: ["ok", "cancel", "update:open"],
  data: () => ({ open: false }),
  methods: {
    handleOk() {
      (this as any).$emit("ok");
    },
  },
  template: `
    <div>
      <button type="button" @click="open = true">打开</button>
      <Modal v-model:open="open" :confirm="confirm" :danger="danger" :ok-text="okText" :cancel-text="cancelText" @ok="handleOk" @cancel="$emit('cancel')">
        <template #title>确认操作</template>
        正文内容
        <template v-if="!confirm" #footer>
          <button type="button" @click="open = false">取消</button>
        </template>
      </Modal>
    </div>
  `,
  components: { Modal },
};

const DrawerHost = {
  emits: ["close", "update:open"],
  data: () => ({ open: false }),
  template: `
    <div>
      <button type="button" @click="open = true">打开抽屉</button>
      <Drawer v-model:open="open" @close="$emit('close')">
        <template #title>藏品详情</template>
        抽屉正文
      </Drawer>
    </div>
  `,
  components: { Drawer },
};

describe("Modal", () => {
  it("打开：遮罩 + role=dialog + aria-modal + 标题关联；关闭后移除", async () => {
    render(ModalHost);
    await userEvent.click(screen.getByRole("button", { name: "打开" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("ax-modal");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby");
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)).toHaveTextContent("确认操作");
    expect(dialog.querySelector(".ax-modal__body")).toHaveTextContent("正文内容");
    expect(document.querySelector(".ax-modal__scrim")).toBeInTheDocument();
    // 焦点移入面板内第一个可聚焦元素
    expect(document.activeElement).not.toBe(document.body);
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("确认形态：？徽章 + 固定确认/取消；danger 变体", async () => {
    const onOk = vi.fn();
    render(ModalHost, { props: { confirm: true, danger: true }, attrs: { onOk } });
    await userEvent.click(screen.getByRole("button", { name: "打开" }));
    expect(document.querySelector(".ax-modal__badge")).toHaveTextContent("？");
    expect(document.querySelector(".ax-modal__badge")).toHaveClass("ax-modal__badge--danger");
    const ok = screen.getByRole("button", { name: "确认" });
    expect(ok).toHaveClass("ax-button--danger");
    await userEvent.click(ok);
    expect(onOk).toHaveBeenCalled();
  });

  it("Esc 与遮罩点击走取消；焦点回原位", async () => {
    const onCancel = vi.fn();
    render(ModalHost, { props: { onCancel } });
    const opener = screen.getByRole("button", { name: "打开" });
    await userEvent.click(opener);
    fireEvent.keyDown(document, { key: "Escape" });
    await Promise.resolve();
    expect(onCancel).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    // 焦点回到打开前的元素
    expect(document.activeElement).toBe(opener);
    // 遮罩点击
    await userEvent.click(opener);
    fireEvent.click(document.querySelector(".ax-modal__scrim")!);
    await Promise.resolve();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("打开时锁定 body 滚动，关闭后恢复", async () => {
    render(ModalHost);
    await userEvent.click(screen.getByRole("button", { name: "打开" }));
    expect(document.body.style.overflow).toBe("hidden");
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(document.body.style.overflow).not.toBe("hidden");
  });
});

describe("Drawer", () => {
  it("右侧滑入：role=dialog + 标题 + 关闭按钮；data-placement", async () => {
    render(DrawerHost);
    await userEvent.click(screen.getByRole("button", { name: "打开抽屉" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("ax-drawer");
    expect(dialog).toHaveAttribute("data-placement", "right");
    expect(dialog.querySelector(".ax-drawer__title")).toHaveTextContent("藏品详情");
    expect(dialog.querySelector(".ax-drawer__body")).toHaveTextContent("抽屉正文");
    expect(screen.getByRole("button", { name: "关闭" })).toBeInTheDocument();
  });

  it("关闭按钮 / Esc / 遮罩三条路径都触发 close", async () => {
    const onClose = vi.fn();
    render(DrawerHost, { props: { onClose } });
    await userEvent.click(screen.getByRole("button", { name: "打开抽屉" }));
    await userEvent.click(screen.getByRole("button", { name: "关闭" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "打开抽屉" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await Promise.resolve();
    expect(onClose).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("button", { name: "打开抽屉" }));
    fireEvent.click(document.querySelector(".ax-drawer__scrim")!);
    await Promise.resolve();
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
