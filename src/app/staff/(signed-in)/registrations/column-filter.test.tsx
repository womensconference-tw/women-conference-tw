// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColumnFilter } from "./column-filter";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
});

const options = (selected: number) =>
  ["全部", "同意", "不同意"].map((label, index) => ({
    label,
    href: `/staff/registrations?consent=${index}`,
    selected: index === selected,
  }));

describe("名單表頭的篩選", () => {
  it("沒篩選時只顯示欄名；有篩選時欄名後面標出只看哪一種", () => {
    const { rerender } = render(<ColumnFilter label="肖像授權" options={options(0)} />);
    expect(screen.getByText("肖像授權")).toBeTruthy();
    rerender(<ColumnFilter label="肖像授權" options={options(2)} />);
    expect(screen.getByText("肖像授權：不同意")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "肖像授權篩選" }) as HTMLSelectElement).value).toBe("2");
  });

  it("選了選項就換到那個選項的網址", async () => {
    render(<ColumnFilter label="肖像授權" options={options(0)} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "肖像授權篩選" }), "不同意");
    expect(push).toHaveBeenCalledWith("/staff/registrations?consent=2");
  });
});
