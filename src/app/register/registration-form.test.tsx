// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoundRegistration, RegistrationInput, SubmitResult } from "@/lib/registration";
import type { RegistrationOptions } from "@/lib/registration-options";
import { RegistrationForm, type EditTarget } from "./registration-form";

// 伺服器動作換成假的：這裡只測畫面上的操作，送出後的規則由報名服務的測試負責。
const register = vi.fn<(input: unknown, submissionKey: unknown) => Promise<SubmitResult>>();
const updateMine = vi.fn<(input: unknown) => Promise<SubmitResult>>();
vi.mock("./actions", () => ({
  register: (input: unknown, submissionKey: unknown) => register(input, submissionKey),
}));
vi.mock("../lookup/actions", () => ({
  updateMine: (input: unknown) => updateMine(input),
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const JINHUA = id(1);
const TAICHUNG = id(2);
const KAOHSIUNG = id(3);
const MORNING = id(11);
const AFTERNOON = id(12);
const TAICHUNG_MORNING = id(13);
const ACTIVITY = id(14);
const QUILTING = id(21);
const FLOWERS = id(22);
const SINGING = id(23);
const CALLIGRAPHY = id(24);
const BENTO = id(31);
const VEGETARIAN = id(32);
const NOODLES = id(33);
const HIKING = id(41);
const WREATH = id(43);
const STAKE = id(51);
const WARD = id(52);

const course = (courseId: string, name: string) => ({
  id: courseId,
  name,
  description: "",
  speaker: "",
  isFull: false,
  pairedWith: null,
});
const limited = (optionId: string, name: string) => ({ id: optionId, name, description: "", isFull: false });

// 三個場地：金華教堂有上午、下午、午后動態三個場次，台中教堂只有一個場次，高雄教堂沒有課程、午餐。
// 讀取當下都還有名額。
const options: RegistrationOptions = {
  venues: [
    {
      id: JINHUA,
      name: "金華教堂",
      sessions: [
        { id: MORNING, name: "上午", courses: [course(QUILTING, "拼布"), course(FLOWERS, "插花")] },
        { id: AFTERNOON, name: "下午", courses: [course(SINGING, "唱歌")] },
        { id: ACTIVITY, name: "午后動態", courses: [course(HIKING, "健行"), course(WREATH, "手作花圈")] },
      ],
      lunchOptions: [limited(BENTO, "便當"), limited(VEGETARIAN, "素食便當")],
    },
    {
      id: TAICHUNG,
      name: "台中教堂",
      sessions: [{ id: TAICHUNG_MORNING, name: "台中上午", courses: [course(CALLIGRAPHY, "書法")] }],
      lunchOptions: [limited(NOODLES, "麵食")],
    },
    { id: KAOHSIUNG, name: "高雄教堂", sessions: [], lunchOptions: [] },
  ],
  stakes: [
    {
      id: STAKE,
      name: "台北支聯會",
      wards: [{ id: WARD, name: "新店支會", nameZh: "新店支會", nameEn: "Xindian Ward" }],
    },
  ],
};

/** 頁面重新讀取後的選項：ids 裡的課程、午餐變成已額滿。每次都是新的物件，跟頁面重新讀取一樣。 */
function withFull(...ids: string[]): RegistrationOptions {
  const mark = <T extends { id: string; isFull: boolean }>(option: T): T =>
    ids.includes(option.id) ? { ...option, isFull: true } : option;
  return {
    ...options,
    venues: options.venues.map((venue) => ({
      ...venue,
      sessions: venue.sessions.map((session) => ({ ...session, courses: session.courses.map(mark) })),
      lunchOptions: venue.lunchOptions.map(mark),
    })),
  };
}

// 她原本在金華教堂上午上拼布、下午不選課、午后動態參加健行，午餐吃便當。
const found: FoundRegistration = {
  id: id(91),
  name: "王小美",
  phone: "0912345678",
  registrationNumber: null,
  email: null,
  lineId: null,
  stakeId: STAKE,
  wardId: WARD,
  venueId: JINHUA,
  courseIds: [QUILTING, HIKING],
  lunchOptionId: BENTO,
  choirPart: null,
  services: [],
  printedHandbook: false,
  portraitConsent: true,
  role: "attendee",
  status: "registered",
  stakeName: "台北支聯會",
  wardName: "新店支會",
};

const onClose = vi.fn();
const edit: EditTarget = {
  registration: found,
  lookup: { name: "王小美", phoneOrNumber: "0912345678" },
  onClose,
};

const step = (text: string) => screen.getByText(new RegExp(`^第 \\d 步（共 5 步）：${text}$`));
const group = (name: string) => screen.getByRole("group", { name });
const radio = (groupName: string, name: string | RegExp) =>
  within(group(groupName)).getByRole<HTMLInputElement>("radio", { name });
const button = (name: string) => screen.getByRole("button", { name });

beforeAll(() => {
  // jsdom 沒有實作捲動：換步驟時捲到最上面，完成頁把報名資料捲進畫面。
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  register.mockReset();
  updateMine.mockReset();
  onClose.mockReset();
});

afterEach(cleanup);

describe("課程的講師", () => {
  it("有講師的課程在選項上顯示講師，沒有的不顯示", async () => {
    const user = userEvent.setup();
    const withSpeaker: RegistrationOptions = {
      ...options,
      venues: options.venues.map((venue) => ({
        ...venue,
        sessions: venue.sessions.map((session) => ({
          ...session,
          courses: session.courses.map((option) => (option.id === QUILTING ? { ...option, speaker: "黃蘋 姐妹" } : option)),
        })),
      })),
    };
    render(<RegistrationForm locale="zh" options={withSpeaker} edit={edit} />);

    await user.click(button("修改課程"));

    expect(radio("上午", /^拼布/).closest("label")!.textContent).toMatch(/講師\s*黃蘋 姐妹/);
    expect(radio("上午", /^插花/).closest("label")!.textContent).not.toContain("講師");
  });
});

describe("課程的自備物品", () => {
  // 插花要自備物品、有講師；手作花圈要自備物品但已額滿。
  const withSupplies: RegistrationOptions = {
    ...options,
    venues: options.venues.map((venue) => ({
      ...venue,
      sessions: venue.sessions.map((session) => ({
        ...session,
        courses: session.courses.map((option) =>
          option.id === FLOWERS
            ? { ...option, description: "剪刀1把", speaker: "黃蘋 姐妹" }
            : option.id === WREATH
              ? { ...option, description: "老虎鉗", isFull: true }
              : option,
        ),
      })),
    })),
  };

  it("自備物品先收起來；按「展開」才看得到、按「收起」收回，都是紅字，每次展開收起都不會改到選的課", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={withSupplies} edit={edit} />);
    await user.click(button("修改課程"));
    const selected = () => [radio("上午", /^拼布/).checked, radio("上午", /^插花/).checked];

    // 選項的名稱仍有課名和講師，自備物品不算在裡面。
    expect(radio("上午", /^插花\s*講師\s*黃蘋 姐妹$/)).toBeTruthy();

    const supplies = screen.getByText("剪刀1把");
    expect(supplies.className).toContain("text-destructive");
    const details = supplies.closest("details")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText("自備物品").className).toContain("text-destructive");
    // 沒有自備物品的課沒有「展開」。
    expect(within(group("上午")).queryAllByText("展開")).toHaveLength(1);
    expect(selected()).toEqual([true, false]);

    await user.click(within(details).getByText("展開"));
    expect(details.open).toBe(true);
    expect(selected()).toEqual([true, false]);

    await user.click(within(details).getByText("收起"));
    expect(details.open).toBe(false);
    expect(selected()).toEqual([true, false]);
  });

  it("額滿的課程也能展開自備物品，但仍不能選", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={withSupplies} edit={edit} />);
    await user.click(button("修改課程"));

    const details = screen.getByText("老虎鉗").closest("details")!;
    await user.click(within(details).getByText("展開"));
    expect(details.open).toBe(true);
    const wreath = radio("午后動態", /^手作花圈/);
    expect(wreath.disabled).toBe(true);
    await user.click(wreath);
    expect(wreath.checked).toBe(false);
    expect(radio("午后動態", /^健行/).checked).toBe(true);
  });

  it("確認頁在選了的課程下面用紅字列出自備物品", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={withSupplies} edit={edit} />);
    await user.click(button("修改課程"));
    await user.click(radio("上午", /^插花/));
    await user.click(button("改好了，回到確認頁"));

    const supplies = screen.getByText(/自備物品：剪刀1把/);
    expect(supplies.className).toContain("text-destructive");
    // 沒選的手作花圈不列。
    expect(screen.queryByText(/自備物品：老虎鉗/)).toBeNull();
  });
});

describe("午餐的說明與照片", () => {
  function lunchOptions(): RegistrationOptions {
    return {
      ...options,
      venues: options.venues.map((venue) =>
        venue.id === JINHUA
          ? {
              ...venue,
              lunchOptions: [
                {
                  id: BENTO,
                  name: "便當",
                  description: "附飲料",
                  isFull: false,
                  photoUrl: "https://example.com/bento.png",
                },
                { id: VEGETARIAN, name: "素食便當", description: "", isFull: true, photoUrl: null },
              ],
            }
          : venue,
      ),
    };
  }

  it("選午餐時看得到說明和完整照片；沒有照片的不顯示圖，額滿的仍看得到名字", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={lunchOptions()} edit={edit} />);
    await user.click(button("修改午餐與服務"));

    const bento = radio("午餐", /^便當/).closest("label")!;
    expect(bento.textContent).toContain("附飲料");
    const image = within(bento).getByRole("img", { name: "便當" });
    expect(image.getAttribute("src")).toBe("https://example.com/bento.png");
    expect(image.className).toContain("object-contain");
    expect(image.closest("a")).toBeNull();

    const vegetarian = radio("午餐", /素食便當/).closest("label")!;
    expect(within(vegetarian).queryByRole("img")).toBeNull();
    expect(radio("午餐", /素食便當/).disabled).toBe(true);
    expect(vegetarian.textContent).toContain("已額滿");
  });

  it("確認頁不顯示午餐照片", () => {
    render(<RegistrationForm locale="zh" options={lunchOptions()} edit={edit} />);
    expect(screen.queryByRole("img", { name: "便當" })).toBeNull();
    expect(screen.getByText("便當")).toBeTruthy();
  });
});

describe("修改報名時換場地", () => {
  // 每一步都會先檢查，沒重選的話「改好了，回到確認頁」「下一步」都會停在要重選的那一步，到不了「確認送出修改」。
  it("課程（含午后動態）、午餐被清空，沒重選就回不到確認頁，也不會送出", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);
    const noneChecked = (name: string) =>
      within(group(name))
        .getAllByRole<HTMLInputElement>("radio")
        .every((input) => !input.checked);

    // 換到台中教堂又改回金華教堂：原本的拼布、便當、健行也不會留著。
    await user.click(button("修改場地"));
    await user.click(radio("場地", "台中教堂"));
    await user.click(radio("場地", "金華教堂"));
    await user.click(button("改好了，回到確認頁"));

    expect(step("選擇課程")).toBeTruthy();
    expect(screen.getByText("每個場次都要選一門課或「不選課」，請選擇還沒選的場次。")).toBeTruthy();
    expect(noneChecked("上午")).toBe(true);
    expect(noneChecked("下午")).toBe(true);
    expect(noneChecked("午后動態")).toBe(true);

    // 選了課再回確認頁：午餐也要重選。
    await user.click(radio("上午", "插花"));
    await user.click(radio("下午", "不選課"));
    await user.click(radio("午后動態", "不選課"));
    await user.click(button("改好了，回到確認頁"));

    expect(step("午餐與服務")).toBeTruthy();
    expect(screen.getByText("請選一份午餐，或選「不需要」。")).toBeTruthy();
    expect(noneChecked("午餐")).toBe(true);
    // 紙本手冊不屬於場地，照樣是她原本選的。
    expect(radio("紙本手冊", /^不需要紙本手冊/).checked).toBe(true);
    expect(updateMine).not.toHaveBeenCalled();

    // 都重選了才送得出去，送出的只有新選的。
    await user.click(radio("午餐", "不需要"));
    await user.click(button("改好了，回到確認頁"));
    updateMine.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenCalledTimes(1);
    expect(updateMine).toHaveBeenLastCalledWith(
      expect.objectContaining({
        changes: expect.objectContaining({
          venueId: JINHUA,
          courseIds: [FLOWERS],
          lunchOptionId: null,
          printedHandbook: false,
        }),
      }),
    );
  });

  // 新場地沒有要重選的題目時，可以直接回確認頁送出；送出的內容不能還帶著原場地的選擇。
  it("換到沒有課程、午餐的場地，送出的不帶原場地的課程、午餐", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    await user.click(button("修改場地"));
    await user.click(radio("場地", "高雄教堂"));
    await user.click(button("改好了，回到確認頁"));
    expect(step("確認修改")).toBeTruthy();
    updateMine.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenCalledTimes(1);
    expect(updateMine).toHaveBeenLastCalledWith(
      expect.objectContaining({
        changes: expect.objectContaining({
          venueId: KAOHSIUNG,
          courseIds: [],
          lunchOptionId: null,
        }),
      }),
    );
  });

  // 唱詩班是獨立的區塊，但和服務意願共用錯誤，游標要先到唱詩班，不能略過它到服務意願（Codex 審查）。
  it("原本的聲部已不能選：按「確認送出修改」跳回午餐與服務，游標停在唱詩班", async () => {
    const user = userEvent.setup();
    // 資料庫裡的舊資料可能是現在已沒有的聲部。
    const registration = { ...found, choirPart: "tenor" as FoundRegistration["choirPart"] };
    render(<RegistrationForm locale="zh" options={options} edit={{ ...edit, registration }} />);

    await user.click(button("確認送出修改"));

    expect(step("午餐與服務")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(radio("即席唱詩班", "不參加")));
    expect(updateMine).not.toHaveBeenCalled();
  });

  // 確認頁的「確認送出修改」會把每一步再檢查一次：她在確認頁時名單可能剛好變了，例如場地多了一個場次。
  it("停在確認頁時場地多了一個還沒選的場次，按「確認送出修改」跳回選課那一步，不會送出", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RegistrationForm locale="zh" options={options} edit={edit} />);
    const evening = { id: id(14), name: "晚上", courses: [course(id(25), "烘焙")] };
    const withEvening: RegistrationOptions = {
      ...options,
      venues: options.venues.map((venue) =>
        venue.id === JINHUA ? { ...venue, sessions: [...venue.sessions, evening] } : venue,
      ),
    };

    rerender(<RegistrationForm locale="zh" options={withEvening} edit={edit} />);
    expect(step("確認修改")).toBeTruthy();
    await user.click(button("確認送出修改"));

    expect(step("選擇課程")).toBeTruthy();
    expect(screen.getByText("每個場次都要選一門課或「不選課」，請選擇還沒選的場次。")).toBeTruthy();
    expect(radio("上午", /拼布/).checked).toBe(true);
    expect(updateMine).not.toHaveBeenCalled();
  });
});

describe("頁面重新讀取選項", () => {
  it("修改時她原本已佔、現在已額滿的課程（含午后動態）、午餐仍選著、可送出；新選的額滿課程被取消並標出", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    await user.click(button("修改課程"));
    await user.click(radio("下午", "唱歌"));
    await user.click(button("改好了，回到確認頁"));
    expect(step("確認修改")).toBeTruthy();
    // 例如她送出失敗後頁面重新讀取：拼布、便當、健行（她的位子）和唱歌（新選的）都已額滿。
    rerender(
      <RegistrationForm locale="zh" options={withFull(QUILTING, BENTO, HIKING, SINGING)} edit={edit} />,
    );

    expect(step("選擇課程")).toBeTruthy();
    expect(screen.getByText("您選的課程剛剛被選滿了，請改選其他課程。其他資料都還在，不用重填。")).toBeTruthy();
    const quilting = radio("上午", /拼布/);
    expect(quilting.checked).toBe(true);
    expect(quilting.disabled).toBe(false);
    expect(within(group("上午")).queryByText("已額滿")).toBeNull();
    const singing = radio("下午", /唱歌/);
    expect(singing.checked).toBe(false);
    expect(singing.disabled).toBe(true);
    expect(within(group("下午")).getByText("已額滿")).toBeTruthy();
    const hiking = radio("午后動態", /健行/);
    expect(hiking.checked).toBe(true);
    expect(hiking.disabled).toBe(false);
    expect(within(group("午后動態")).queryByText("已額滿")).toBeNull();

    await user.click(radio("下午", "不選課"));
    await user.click(button("下一步"));

    expect(radio("午餐", /^便當/).checked).toBe(true);
    expect(radio("午餐", /^便當/).disabled).toBe(false);
    expect(within(group("午餐")).queryByText("已額滿")).toBeNull();

    updateMine.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("下一步"));
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenCalledTimes(1);
    expect(updateMine).toHaveBeenLastCalledWith(
      expect.objectContaining({
        registrationId: found.id,
        changes: expect.objectContaining({ lunchOptionId: BENTO }),
      }),
    );
    const { changes } = updateMine.mock.lastCall?.[0] as { changes: RegistrationInput };
    expect(changes.courseIds.toSorted()).toEqual([QUILTING, HIKING].toSorted());
    expect(screen.getByRole("heading", { name: "修改完成" })).toBeTruthy();
  });

  it("修改時新選的午餐剛額滿：被取消並標出，她原本的那一個仍可選", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    await user.click(button("修改午餐與服務"));
    await user.click(radio("午餐", "素食便當"));
    await user.click(button("改好了，回到確認頁"));
    expect(step("確認修改")).toBeTruthy();
    // 重新讀取時她新選的素食便當額滿了；她原本的便當也額滿，但那是她的位子。
    rerender(<RegistrationForm locale="zh" options={withFull(BENTO, VEGETARIAN)} edit={edit} />);

    expect(step("午餐與服務")).toBeTruthy();
    expect(screen.getByText("您選的午餐剛剛被訂完了，請改選其他午餐。其他資料都還在，不用重填。")).toBeTruthy();
    expect(radio("午餐", /素食便當/).checked).toBe(false);
    expect(radio("午餐", /素食便當/).disabled).toBe(true);
    expect(within(group("午餐")).getAllByText("已額滿")).toHaveLength(1);
    expect(radio("午餐", /^便當/).checked).toBe(false);
    expect(radio("午餐", /^便當/).disabled).toBe(false);
    expect(updateMine).not.toHaveBeenCalled();
  });

  it("報名時剛額滿的課程（含午后動態）、午餐被取消並標出，跳回選課那一步；改選後送出新選的", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RegistrationForm locale="zh" options={options} />);

    await user.type(screen.getByLabelText("姓名"), "王小美");
    await user.type(screen.getByLabelText("電話"), "0912345678");
    await user.click(radio("支聯會", "台北支聯會"));
    await user.click(radio("支會", "新店支會"));
    await user.click(button("下一步"));
    await user.click(radio("場地", "金華教堂"));
    await user.click(button("下一步"));
    await user.click(radio("上午", "拼布"));
    await user.click(radio("下午", "唱歌"));
    await user.click(radio("午后動態", "健行"));
    await user.click(button("下一步"));
    await user.click(radio("午餐", "便當"));
    await user.click(radio("紙本手冊", /^需要紙本手冊/));
    await user.click(button("下一步"));
    expect(step("肖像權同意與確認")).toBeTruthy();

    rerender(<RegistrationForm locale="zh" options={withFull(QUILTING, BENTO, HIKING)} />);

    expect(step("選擇課程")).toBeTruthy();
    expect(screen.getByText("您選的課程剛剛被選滿了，請改選其他課程。其他資料都還在，不用重填。")).toBeTruthy();
    const quilting = radio("上午", /拼布/);
    expect(quilting.checked).toBe(false);
    expect(quilting.disabled).toBe(true);
    expect(within(group("上午")).getByText("已額滿")).toBeTruthy();
    const hiking = radio("午后動態", /健行/);
    expect(hiking.checked).toBe(false);
    expect(hiking.disabled).toBe(true);
    expect(within(group("午后動態")).getByText("已額滿")).toBeTruthy();
    // 還有名額的唱歌照樣選著。
    expect(radio("下午", "唱歌").checked).toBe(true);

    await user.click(radio("上午", "插花"));
    await user.click(radio("午后動態", "不選課"));
    await user.click(button("下一步"));

    expect(radio("午餐", /^便當/).checked).toBe(false);
    expect(radio("午餐", /^便當/).disabled).toBe(true);
    expect(within(group("午餐")).getByText("已額滿")).toBeTruthy();
    expect(screen.getByText("您選的午餐剛剛被訂完了，請改選其他午餐。其他資料都還在，不用重填。")).toBeTruthy();
    expect(register).not.toHaveBeenCalled();

    await user.click(radio("午餐", "素食便當"));
    await user.click(button("下一步"));
    await user.click(screen.getByRole("radio", { name: "我已閱讀並同意肖像使用授權。" }));
    register.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("確認送出報名"));

    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenLastCalledWith(
      expect.objectContaining({
        venueId: JINHUA,
        lunchOptionId: VEGETARIAN,
      }),
      expect.any(String),
    );
    // 課程的順序不影響報名。
    expect((register.mock.lastCall?.[0] as RegistrationInput).courseIds.toSorted()).toEqual([FLOWERS, SINGING]);
    expect(screen.getByRole("heading", { name: "報名完成" })).toBeTruthy();
  });
});

describe("肖像使用授權", () => {
  async function fillToReview(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText("姓名"), "王小美");
    await user.type(screen.getByLabelText("電話"), "0912345678");
    await user.click(radio("支聯會", "台北支聯會"));
    await user.click(radio("支會", "新店支會"));
    await user.click(button("下一步"));
    await user.click(radio("場地", "高雄教堂"));
    await user.click(button("下一步"));
    await user.click(button("下一步"));
    await user.click(radio("紙本手冊", /^不需要紙本手冊/));
    await user.click(button("下一步"));
  }

  it("說明與完整同意書（先收起來，讓與人帶入她的姓名）；沒選同不同意就不送出", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} />);
    await fillToReview(user);

    expect(screen.getByText("本活動期間將進行拍照及錄影，作為活動紀錄、教會刊物、網站及相關宣傳用途。")).toBeTruthy();
    expect(screen.getByText("不同意肖像使用授權，不影響您參加本次姐妹大會。")).toBeTruthy();
    const full = screen.getByText("閱讀完整肖像使用授權同意書").closest("details")!;
    expect(full.open).toBe(false);
    await user.click(screen.getByText("閱讀完整肖像使用授權同意書"));
    expect(full.open).toBe(true);
    expect(within(full).getAllByText("讓與人：王小美")).toHaveLength(1);
    expect(within(full).getByText("*中文僅供參考，僅英文內容具備法律約束力。")).toBeTruthy();
    // 中文標題與開頭跟條款一樣稱「轉讓書」（#152）。
    expect(within(full).getByText("肖像使用轉讓書")).toBeTruthy();
    expect(
      within(full).getByText(
        "本肖像使用轉讓書（以下簡稱「本轉讓書」）係由 Intellectual Reserve, Inc.（以下簡稱「IRI」）與下列讓與人雙方所訂立之協議及轉讓文件：",
      ),
    ).toBeTruthy();
    // 英文原文是新版的 1～4 條，沒有舊版第 5 條「個人資料傳輸至美國」（#152）。
    // 新版第 1 條「(collectively “IRI”)」後面沒有逗號，第 4 條「relates to this Release」後面有逗號。
    expect(within(full).getByText(/^1\. Grantor .*\(collectively “IRI”\) the full right/)).toBeTruthy();
    expect(within(full).getByText(/^4\. Grantor hereby acknowledges/)).toBeTruthy();
    expect(within(full).getByText(/relates to this Release, the parties agree/)).toBeTruthy();
    expect(within(full).queryByText(/^5\. Grantor/)).toBeNull();
    expect(within(full).queryByText(/transfer to the United States/)).toBeNull();

    await user.click(button("確認送出報名"));
    expect(register).not.toHaveBeenCalled();
    expect(screen.getByText("請選擇是否同意肖像使用授權。")).toBeTruthy();
  });

  it("選「我不同意」也能送出，送出的是不同意", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} />);
    await fillToReview(user);

    await user.click(screen.getByRole("radio", { name: "我不同意肖像使用授權。" }));
    register.mockResolvedValueOnce({ ok: false, errors: { form: "notOpen" } });
    await user.click(button("確認送出報名"));

    expect(register).toHaveBeenCalledWith(expect.objectContaining({ portraitConsent: false }), expect.anything());
  });
});

describe("修改報名時的肖像使用授權", () => {
  it("確認頁選好她原本的選擇；改成不同意後送出", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    expect(screen.getByRole<HTMLInputElement>("radio", { name: "我已閱讀並同意肖像使用授權。" }).checked).toBe(true);
    await user.click(screen.getByRole("radio", { name: "我不同意肖像使用授權。" }));
    updateMine.mockResolvedValueOnce({ ok: true, registration: { ...found, portraitConsent: false } });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenLastCalledWith(
      expect.objectContaining({ changes: expect.objectContaining({ portraitConsent: false }) }),
    );
  });

  it("原本不同意的，確認頁選好「我不同意」，可以改成同意", async () => {
    const user = userEvent.setup();
    render(
      <RegistrationForm
        locale="zh"
        options={options}
        edit={{ ...edit, registration: { ...found, portraitConsent: false } }}
      />,
    );

    expect(screen.getByRole<HTMLInputElement>("radio", { name: "我不同意肖像使用授權。" }).checked).toBe(true);
    await user.click(screen.getByRole("radio", { name: "我已閱讀並同意肖像使用授權。" }));
    updateMine.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenLastCalledWith(
      expect.objectContaining({ changes: expect.objectContaining({ portraitConsent: true }) }),
    );
  });
});

// 報名者自己選身分類別（#132）。
describe("身分類別", () => {
  it("一打開就選好與會姐妹；改選講師後送出，送出的是講師", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} />);

    expect(radio("身分類別", "與會姐妹").checked).toBe(true);
    await user.type(screen.getByLabelText("姓名"), "王小美");
    await user.type(screen.getByLabelText("電話"), "0912345678");
    await user.click(radio("支聯會", "台北支聯會"));
    await user.click(radio("支會", "新店支會"));
    await user.click(radio("身分類別", "講師"));
    await user.click(button("下一步"));
    await user.click(radio("場地", "高雄教堂"));
    await user.click(button("下一步"));
    await user.click(button("下一步"));
    await user.click(radio("紙本手冊", /^不需要紙本手冊/));
    await user.click(button("下一步"));
    expect(screen.getByText("身分類別").nextElementSibling?.textContent).toBe("講師");
    await user.click(screen.getByRole("radio", { name: "我已閱讀並同意肖像使用授權。" }));
    register.mockResolvedValueOnce({ ok: false, errors: { form: "notOpen" } });
    await user.click(button("確認送出報名"));

    expect(register).toHaveBeenCalledWith(expect.objectContaining({ role: "speaker" }), expect.anything());
  });

  it("修改報名時帶出她原本的身分類別，改成志工後送出", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    await user.click(button("修改聯絡資料與身分類別"));
    expect(radio("身分類別", "與會姐妹").checked).toBe(true);
    await user.click(radio("身分類別", "志工"));
    await user.click(button("改好了，回到確認頁"));
    updateMine.mockResolvedValueOnce({ ok: true, registration: { ...found, role: "volunteer" } });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenCalledWith(
      expect.objectContaining({ changes: expect.objectContaining({ role: "volunteer" }) }),
    );
  });

  // 她查詢之後，總管理員可能改了她的身分類別；她沒動這一題，就不能用查詢時的舊值蓋回去。
  it("修改報名時沒動身分類別，不送身分類別", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    await user.click(button("修改聯絡資料與身分類別"));
    await user.type(screen.getByLabelText("Email（選填）"), "mei@example.com");
    await user.click(button("改好了，回到確認頁"));
    updateMine.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: expect.objectContaining({ email: "mei@example.com", role: null }),
      }),
    );
  });

  // 第一次送出其實已經存成志工，只是回應沒回來；她再選回與會姐妹送出，要真的改回去。
  it("修改報名時點過身分類別，就照她畫面上選的送出，即使和查詢時一樣", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);

    await user.click(button("修改聯絡資料與身分類別"));
    await user.click(radio("身分類別", "志工"));
    await user.click(button("改好了，回到確認頁"));
    updateMine.mockRejectedValueOnce(new Error("連線中斷"));
    await user.click(button("確認送出修改"));
    await screen.findByText(/系統暫時出了問題/);

    await user.click(button("修改聯絡資料與身分類別"));
    await user.click(radio("身分類別", "與會姐妹"));
    await user.click(button("改好了，回到確認頁"));
    updateMine.mockResolvedValueOnce({ ok: true, registration: found });
    await user.click(button("確認送出修改"));

    expect(updateMine).toHaveBeenLastCalledWith(
      expect.objectContaining({ changes: expect.objectContaining({ role: "attendee" }) }),
    );
  });
});

describe("預覽報名表", () => {
  it("可以一路點到確認頁，但送出按鈕停用，按了也不會送出報名", async () => {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} preview />);

    await user.type(screen.getByLabelText("姓名"), "王小美");
    await user.type(screen.getByLabelText("電話"), "0912345678");
    await user.click(radio("支聯會", "台北支聯會"));
    await user.click(radio("支會", "新店支會"));
    await user.click(button("下一步"));
    await user.click(radio("場地", "金華教堂"));
    await user.click(button("下一步"));
    await user.click(radio("上午", "拼布"));
    await user.click(radio("下午", "唱歌"));
    await user.click(radio("午后動態", "健行"));
    await user.click(button("下一步"));
    await user.click(radio("午餐", "便當"));
    await user.click(radio("紙本手冊", /^需要紙本手冊/));
    await user.click(button("下一步"));
    expect(step("肖像權同意與確認")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "我已閱讀並同意肖像使用授權。" }));

    const submit = button("預覽模式不能送出");
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "確認送出報名" })).toBeNull();
    await user.click(submit);
    // 不經過按鈕直接送出表單（例如在輸入框按 Enter）也不會送出報名。
    fireEvent.submit(submit.closest("form")!);

    expect(register).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "報名完成" })).toBeNull();
  });
});

describe("完成頁的 LINE 群組", () => {
  const VOLUNTEER_URL = "https://line.me/R/ti/g/volunteer";
  const CHOIR_URL = "https://line.me/R/ti/g/choir";

  async function submitEdit(result: SubmitResult) {
    const user = userEvent.setup();
    render(<RegistrationForm locale="zh" options={options} edit={edit} />);
    updateMine.mockResolvedValueOnce(result);
    await user.click(button("確認送出修改"));
    await screen.findByRole("heading", { name: "修改完成" });
  }

  it("有參加服務和即席唱詩班：報名資料下面用紅字列出兩個群組的連結，名稱開頭是年度，沒有 QR Code", async () => {
    await submitEdit({
      ok: true,
      registration: { ...found, choirPart: "alto", services: ["reception"] },
      lineGroups: {
        year: 2027,
        links: [
          { kind: "volunteer", url: VOLUNTEER_URL },
          { kind: "choir", url: CHOIR_URL },
        ],
      },
    });

    const volunteer = screen.getByRole<HTMLAnchorElement>("link", { name: "2027金華教堂志工群組" });
    expect(volunteer.href).toBe(VOLUNTEER_URL);
    const choir = screen.getByRole<HTMLAnchorElement>("link", { name: "2027金華教堂即席唱詩班群組" });
    expect(choir.href).toBe(CHOIR_URL);
    for (const link of [volunteer, choir]) expect(link.className).toContain("text-destructive");
    expect(screen.getByText("請點下面的連結加入 LINE 群組：")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("沒有要給的群組時不列 LINE 群組", async () => {
    await submitEdit({ ok: true, registration: found });

    expect(screen.queryByText("請點下面的連結加入 LINE 群組：")).toBeNull();
    expect(screen.queryByRole("link", { name: /群組$/ })).toBeNull();
  });
});
