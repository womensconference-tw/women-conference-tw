// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScopeFields } from "./scope-fields";

afterEach(cleanup);

const regionSelect = () => screen.getByRole("combobox", { name: /負責的區/ }) as HTMLSelectElement;
const roleSelect = () => screen.getByRole("combobox", { name: /角色/ }) as HTMLSelectElement;

describe("角色與負責的區", () => {
  it("新增帳號時區停在「請選擇」，一定要選了才能送出，不會沒選就變成全區", () => {
    render(<ScopeFields />);

    expect(regionSelect().value).toBe("");
    expect(regionSelect().required).toBe(true);
    expect(regionSelect().selectedOptions[0].textContent).toBe("請選擇");
    expect(regionSelect().selectedOptions[0].disabled).toBe(true);
  });

  it.each(["course_team", "registration_team"] as const)("課務組、報報組都可以選全區或一區（%s）", (role) => {
    render(<ScopeFields />);
    fireEvent.change(roleSelect(), { target: { value: role } });

    const options = [...regionSelect().options].filter((option) => !option.disabled).map((option) => option.textContent);
    expect(options).toEqual(["全區", "北區", "中區", "南區"]);
  });

  it("修改帳號時停在原本的區，原本是全區就停在全區", () => {
    render(<ScopeFields role="course_team" region={null} />);
    expect(regionSelect().selectedOptions[0].textContent).toBe("全區");
    cleanup();

    render(<ScopeFields role="registration_team" region="central" />);
    expect(regionSelect().selectedOptions[0].textContent).toBe("中區");
  });

  it("總管理員改成課務組時，區停在「請選擇」，不會沿用總管理員的不分區而變成全區", () => {
    render(<ScopeFields role="admin" region={null} />);
    fireEvent.change(roleSelect(), { target: { value: "course_team" } });

    expect(regionSelect().value).toBe("");
    expect(regionSelect().required).toBe(true);
  });
});
