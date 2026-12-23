import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TransactionSql } from "postgres";
import { adminClient, anonClient, databaseClient, must, serverClient, signedInClient } from "../../test/supabase";
import { getCurrentConference } from "./conference";
import { toTaipeiDateTimeInput } from "./schedule";
import { getProgramme, type Programme } from "./programme";
import { cancelRegistration, submitRegistration, updateRegistration, type RegistrationInput } from "./registration";
import { listRegistrations } from "./registration-list";
import { copyConference, createFirstConference, listConferences, setCurrentConference } from "./years";
import { replaceLunchPhoto } from "./lunch-photo";

const admin = adminClient();
const DAY = 24 * 60 * 60 * 1000;

let previousCurrentIds: string[] = [];
let sourceId: string;
let stakeId: string;
let wardId: string;
let headAdmin: SupabaseClient;
let courseTeam: SupabaseClient;
let registrationTeam: SupabaseClient;

// 每個測試有一個還沒開放報名的 2099 目前年度（lastYear() 把它變成已截止的去年）、一位總管理員、一位北區課務組、一位北區報報組；測完全部刪掉。
beforeEach(async () => {
  const current = must(await admin.from("conferences").select("id").eq("is_current", true));
  previousCurrentIds = current.map((row) => row.id);
  must(await admin.from("conferences").update({ is_current: false }).eq("is_current", true));

  const now = Date.now();
  sourceId = must(
    await admin
      .from("conferences")
      .insert({
        year: 2099,
        conference_date: "2099-05-15",
        announce_at: new Date(now - 2 * DAY).toISOString(),
        registration_opens_at: new Date(now + DAY).toISOString(),
        registration_closes_at: new Date(now + 2 * DAY).toISOString(),
        is_current: true,
      })
      .select("id")
      .single(),
  ).id;

  stakeId = must(await admin.from("stakes").insert({ region: "north", name_zh: "測試年度支聯會" }).select("id").single()).id;
  wardId = must(await admin.from("wards").insert({ stake_id: stakeId, name_zh: "測試年度支會" }).select("id").single()).id;

  const staff = [
    { email: "head@example.com", role: "admin", region: null },
    { email: "course@example.com", role: "course_team", region: "north" },
    { email: "report@example.com", role: "registration_team", region: "north" },
  ];
  for (const { email, ...scope } of staff) {
    const user = must(await admin.auth.admin.createUser({ email, email_confirm: true })).user;
    must(await admin.from("staff_members").insert({ user_id: user.id, ...scope }));
  }
  [headAdmin, courseTeam, registrationTeam] = await Promise.all(staff.map(({ email }) => signedInClient(email)));
});

afterEach(async () => {
  must(await admin.from("staff_members").delete().not("user_id", "is", null));
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) must(await admin.auth.admin.deleteUser(user.id));
  // 刪掉年度大會時，它的場地、課程與報名一起刪除。
  must(await admin.from("conferences").delete().gte("year", 2099));
  must(await admin.from("wards").delete().eq("stake_id", stakeId));
  must(await admin.from("stakes").delete().eq("id", stakeId));
  if (previousCurrentIds.length > 0) {
    must(await admin.from("conferences").update({ is_current: true }).in("id", previousCurrentIds));
  }
});

/** 表單上的台灣時間（datetime-local 的格式），距離現在 offset 毫秒。 */
function taipei(offset: number): string {
  return toTaipeiDateTimeInput(new Date(Date.now() + offset).toISOString());
}

/**
 * 午餐照片複製清單沒有固定順序。這個客戶端把指定的來源路徑排到最前面，
 * 後面還留著其他照片，才能確定「第一張失敗就停」時後面的照片不會被拷。
 */
function missingPhotoFirst(client: SupabaseClient, sourcePath: string): SupabaseClient {
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop !== "rpc") {
        const value = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      }
      return (fn: string, args: Record<string, unknown>) => {
        const query = target.rpc(fn, args);
        if (fn !== "lunch_photo_copy_plan") return query;
        return {
          then(onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
            return Promise.resolve(query)
              .then((result: { data: { source_path: string }[] | null; error: { message: string } | null }) => {
                if (result.error) return result;
                const rows = result.data ?? [];
                const failed = rows.filter((row) => row.source_path === sourcePath);
                const rest = rows.filter((row) => row.source_path !== sourcePath);
                if (failed.length !== 1 || rest.length === 0) throw new Error("複製清單無法把失敗的照片排在前面");
                return { ...result, data: [...failed, ...rest] };
              })
              .then(onFulfilled, onRejected);
          },
        };
      };
    },
  }) as SupabaseClient;
}

async function copied(client = headAdmin) {
  const result = await copyConference(client, { sourceConferenceId: sourceId, year: "2100", conferenceDate: "2100-05-15" });
  if (!result.ok) throw new Error(`複製失敗：${result.error}`);
  return result.conferenceId;
}

/** 把複製出來的年度設為目前年度，時程是報名前（明天開放）。 */
async function switchedTo(conferenceId: string) {
  const result = await setCurrentConference(headAdmin, {
    conferenceId,
    announceAt: taipei(-DAY),
    registrationOpensAt: taipei(DAY),
    registrationClosesAt: taipei(2 * DAY),
  });
  if (!result.ok) throw new Error(`切換失敗：${result.error}`);
}

/**
 * 2099 年的完整安排：一個場地、兩個場次、三門課（其中兩門成對、一門有教室與講師）、限量午餐、午后動態（第三個場次，裡面一門不限量的課）、
 * 舊首頁的內容（主題經文、歡迎詞、常見問題、自訂區塊、大會特色、大會程序），以及一筆報名。建好後把時程移到過去（已截止），像去年一樣。
 */
/** 支聯會、支會名單不分年度，人物用 seed 的第一個支會。 */
async function seedWard() {
  return must(await admin.from("wards").select("id, stake_id").order("id").limit(1).single());
}

async function lastYear() {
  must(
    await admin
      .from("conferences")
      .update({
        start_time: "09:00",
        end_time: "16:00",
        theme_scripture_zh: "你的兒女都要受耶和華的教訓",
        theme_scripture_en: "All thy children shall be taught of the Lord",
        welcome_zh: "歡迎姐妹們",
        welcome_signature_zh: "2099台灣姐妹大會籌備委員會",
        welcome_signature_en: "2099 Organizing Committee",
        hero_alt_zh: "2099 主視覺",
        hero_mobile_zh_path: `${sourceId}/mobile-zh-${crypto.randomUUID()}.png`,
        admin_line_id: "@twsisters",
      })
      .eq("id", sourceId),
  );
  const insert = async (table: string, row: Record<string, unknown>) =>
    must(await admin.from(table).insert({ conference_id: sourceId, ...row }).select("id").single()).id as string;
  const venue = await insert("venues", { region: "north", name_zh: "台北金華教堂", features_zh: "另有午后動態" });
  const first = await insert("sessions", { venue_id: venue, position: 1, name_zh: "第一場" });
  const second = await insert("sessions", { venue_id: venue, position: 2, name_zh: "第二場" });
  const service = await insert("highlights", { position: 2, name_zh: "公益服務" });
  const honor = await insert("highlights", {
    position: 3,
    name_zh: "向貴賓致敬",
    page_template: "honor",
    subtitle_zh: "80 歲長輩",
    lead_quote_zh: "值得尊敬的姐妹",
    lead_quote_source_en: "Source",
  });
  await insert("highlight_people", {
    highlight_id: honor,
    position: 2,
    name_zh: "黃蘋 姐妹",
  });
  const ward = await seedWard();
  await insert("highlight_people", {
    highlight_id: honor,
    position: 1,
    stake_id: ward.stake_id,
    ward_id: ward.id,
    service_area_en: "Taipei Mission",
    name_zh: "沈亦斌 姐妹",
    photo_path: `${sourceId}/00000000-0000-4000-8000-000000000000.jpg`,
    photo_focus: 20,
  });
  const choir = await insert("highlights", {
    position: 1,
    name_zh: "即席唱詩班",
    name_en: "Choir",
    summary_zh: "跟著影片練唱",
    description_zh: "[練唱影片](https://www.youtube.com/)",
    page_template: "choir",
    image_path: `${sourceId}/11111111-1111-4111-8111-111111111111.jpg`,
    image_alt_zh: "唱詩的照片",
    closing_en: "Come and join us!",
  });
  must(
    await admin.from("highlight_venues").insert({
      conference_id: sourceId,
      highlight_id: choir,
      venue_id: venue,
      show_title_zh: "金華場",
      poster_path: `${sourceId}/22222222-2222-4222-8222-222222222222.png`,
      poster_alt_en: "Poster",
    }),
  );
  await insert("highlight_venue_team", { highlight_id: choir, venue_id: venue, position: 2, role_zh: "司琴", name_zh: "曾明潔" });
  await insert("highlight_venue_team", {
    highlight_id: choir,
    venue_id: venue,
    position: 1,
    role_zh: "指揮",
    name_zh: "黃淑真",
    photo_path: `${sourceId}/33333333-3333-4333-8333-333333333333.webp`,
    photo_focus: 30,
    bio_en: "Bio",
  });
  const genealogy = await insert("courses", {
    session_id: first,
    title_zh: "家譜入門",
    capacity: 20,
    speaker_zh: "蔡婷儀",
    speaker_en: "Tsai Ting-yi",
  });
  await insert("courses", { session_id: first, position: 1, title_zh: "自由選課" });
  // 貴賓對應到課程（教堂從課程帶）；另一位只選教堂。
  must(
    await admin
      .from("highlight_people")
      .update({ venue_id: venue, course_id: genealogy, bio_zh: "貴賓介紹", outline_en: "Point" })
      .eq("highlight_id", honor)
      .eq("name_zh", "沈亦斌 姐妹"),
  );
  must(
    await admin
      .from("highlight_people")
      .update({ venue_id: venue, course_title_zh: "她的故事" })
      .eq("highlight_id", honor)
      .eq("name_zh", "黃蘋 姐妹"),
  );
  const genealogyTwo = await insert("courses", { session_id: second, title_zh: "家譜進階", capacity: 20 });
  const afternoon = await insert("sessions", { venue_id: venue, position: 3, name_zh: "午后動態" });
  await insert("courses", { session_id: afternoon, title_zh: "手作花圈", speaker_zh: "余心愛", highlight_id: service });
  const agendaItem = await insert("agenda_items", { position: 1, start_time: "11:00", end_time: "11:50", name_zh: "第一場次" });
  const serviceItem = await insert("agenda_items", {
    position: 2,
    start_time: "12:30",
    end_time: "13:15",
    name_zh: "公益服務說明",
    name_en: "Service",
  });
  must(
    await admin.from("agenda_item_parts").insert([
      { conference_id: sourceId, agenda_item_id: agendaItem, position: 1, name_zh: "公益服務", name_en: "", highlight_id: service },
      { conference_id: sourceId, agenda_item_id: agendaItem, position: 2, name_zh: "見證", name_en: "", highlight_id: null },
    ]),
  );
  must(
    await admin.from("agenda_item_venues").insert({
      conference_id: sourceId,
      agenda_item_id: agendaItem,
      venue_id: venue,
      place_zh: "一樓大會堂",
      session_id: first,
    }),
  );
  must(
    await admin.from("agenda_item_venues").insert({
      conference_id: sourceId,
      agenda_item_id: serviceItem,
      venue_id: venue,
      highlight_id: honor,
    }),
  );
  must(
    await admin.from("highlight_venues").insert({
      conference_id: sourceId,
      highlight_id: service,
      venue_id: venue,
      body_zh: "在一樓大廳",
      body_en: "In the 1F lobby",
    }),
  );
  must(await admin.from("course_classrooms").insert({ course_id: genealogy, classroom: "201 教室", classroom_en: "Room 201" }));
  must(await admin.from("course_pairs").insert({ conference_id: sourceId, first_course_id: genealogy, second_course_id: genealogyTwo }));
  const lunch = await insert("lunch_options", { venue_id: venue, name_zh: "素食便當", capacity: 30 });
  await insert("faqs", { question_zh: "要收費嗎？", answer_zh: "不用。" });
  await insert("custom_blocks", { title_zh: "交通資訊", button_label_zh: "查看", button_url: "/lookup" });

  const registration = await insert("registrations", {
    venue_id: venue,
    stake_id: stakeId,
    ward_id: wardId,
    name: "去年的報名者",
    phone: "0912345678",
    portrait_consented_at: new Date().toISOString(),
    locale: "zh",
    lunch_option_id: lunch,
  });
  must(
    await admin
      .from("registration_courses")
      .insert({ registration_id: registration, venue_id: venue, session_id: first, course_id: genealogy }),
  );

  const now = Date.now();
  must(
    await admin
      .from("conferences")
      .update({
        announce_at: new Date(now - 30 * DAY).toISOString(),
        registration_opens_at: new Date(now - 20 * DAY).toISOString(),
        registration_closes_at: new Date(now - 10 * DAY).toISOString(),
      })
      .eq("id", sourceId),
  );
}

/** 課程安排去掉編號，只留看得到的內容與名額；成對課程以課名表示。 */
function arrangement(programme: Programme) {
  const titles = new Map(
    programme.venues.flatMap((venue) => venue.sessions.flatMap((session) => session.courses)).map((course) => [course.id, course.nameZh]),
  );
  return {
    venues: programme.venues.map((venue) => ({
      nameZh: venue.nameZh,
      region: venue.region,
      sessions: venue.sessions.map((session) => ({
        nameZh: session.nameZh,
        courses: session.courses.map((course) => [course.nameZh, course.capacity, course.classroom, course.classroomEn]),
      })),
      lunchOptions: venue.lunchOptions.map((lunch) => [lunch.nameZh, lunch.capacity]),
    })),
    coursePairs: programme.coursePairs.map((pair) => [titles.get(pair.firstCourseId), titles.get(pair.secondCourseId)]),
  };
}

describe("複製去年建立新年度", () => {
  it("場地、場次（含午后動態）、課程、名額、教室（含英文）、成對課程、午餐都複製過去", async () => {
    await lastYear();

    await switchedTo(await copied());

    const programme = (await getProgramme(headAdmin))!;
    expect(programme.year).toBe(2100);
    expect(arrangement(programme)).toEqual({
      venues: [
        {
          nameZh: "台北金華教堂",
          region: "north",
          sessions: [
            {
              nameZh: "第一場",
              courses: [
                ["家譜入門", 20, "201 教室", "Room 201"],
                ["自由選課", null, null, ""],
              ],
            },
            { nameZh: "第二場", courses: [["家譜進階", 20, null, ""]] },
            { nameZh: "午后動態", courses: [["手作花圈", null, null, ""]] },
          ],
          lunchOptions: [["素食便當", 30]],
        },
      ],
      coursePairs: [["家譜入門", "家譜進階"]],
    });
  });

  it("排序數字相同的場次，複製後仍是原本的順序，成對課程照樣複製", async () => {
    const venue = must(
      await admin.from("venues").insert({ conference_id: sourceId, region: "north", name_zh: "台北金華教堂" }).select("id").single(),
    ).id;
    // 五個排序數字都是 0 的場次，顯示順序由編號決定；每個場次一門課。
    for (const name of ["甲", "乙", "丙", "丁", "戊"]) {
      const session = must(
        await admin.from("sessions").insert({ conference_id: sourceId, venue_id: venue, name_zh: `${name}場` }).select("id").single(),
      ).id;
      must(await admin.from("courses").insert({ conference_id: sourceId, session_id: session, title_zh: `${name}課` }));
    }
    const before = (await getProgramme(headAdmin))!.venues[0].sessions;
    // 依顯示順序相鄰的第二、三個場次的課設成對。
    must(
      await admin.from("course_pairs").insert({
        conference_id: sourceId,
        first_course_id: before[1].courses[0].id,
        second_course_id: before[2].courses[0].id,
      }),
    );

    await switchedTo(await copied());

    const after = arrangement((await getProgramme(headAdmin))!);
    expect(after.venues[0].sessions.map((session) => session.nameZh)).toEqual(before.map((session) => session.nameZh));
    expect(after.coursePairs).toEqual([[before[1].courses[0].nameZh, before[2].courses[0].nameZh]]);
  });

  it("去年報名開放後調過場次順序、成對課程不再相鄰時，其他照樣複製，那一組不複製並告知", async () => {
    const venue = must(
      await admin.from("venues").insert({ conference_id: sourceId, region: "north", name_zh: "台北金華教堂" }).select("id").single(),
    ).id;
    const course = async (position: number, name: string) => {
      const session = must(
        await admin
          .from("sessions")
          .insert({ conference_id: sourceId, venue_id: venue, position, name_zh: `${name}場` })
          .select("id")
          .single(),
      ).id;
      const id = must(
        await admin.from("courses").insert({ conference_id: sourceId, session_id: session, title_zh: `${name}課` }).select("id").single(),
      ).id;
      return { session, id };
    };
    const a = await course(1, "甲");
    const b = await course(2, "乙");
    const c = await course(3, "丙");
    must(await admin.from("course_pairs").insert({ conference_id: sourceId, first_course_id: a.id, second_course_id: b.id }));
    // 開放報名後只能調排序：把丙場移到甲、乙中間。
    must(await admin.from("conferences").update({ registration_opens_at: new Date(Date.now() - DAY).toISOString() }).eq("id", sourceId));
    must(await admin.from("sessions").update({ position: 3 }).eq("id", b.session));
    must(await admin.from("sessions").update({ position: 2 }).eq("id", c.session));

    const result = await copyConference(headAdmin, { sourceConferenceId: sourceId, year: "2100", conferenceDate: "2100-05-15" });

    expect(result).toMatchObject({ ok: true, skippedCoursePairs: 1 });
    await switchedTo((result as { conferenceId: string }).conferenceId);
    const after = arrangement((await getProgramme(headAdmin))!);
    expect(after.venues[0].sessions.map((session) => session.nameZh)).toEqual(["甲場", "丙場", "乙場"]);
    expect(after.coursePairs).toEqual([]);
  });

  it("大會開始、結束時間與課程講師帶過去；課程不帶分類", async () => {
    await lastYear();

    const id = await copied();

    expect(must(await admin.from("conferences").select("start_time, end_time").eq("id", id).single())).toEqual({
      start_time: "09:00:00",
      end_time: "16:00:00",
    });
    const courses = must(await admin.from("courses").select("title_zh, speaker_zh, speaker_en, highlight_id").eq("conference_id", id));
    expect(courses).toEqual(
      expect.arrayContaining([
        { title_zh: "家譜入門", speaker_zh: "蔡婷儀", speaker_en: "Tsai Ting-yi", highlight_id: null },
        { title_zh: "手作花圈", speaker_zh: "余心愛", speaker_en: "", highlight_id: null },
      ]),
    );
    expect(courses.every((course) => course.highlight_id === null)).toBe(true);
  });

  // 首頁移到大會網站（ADR 0012）：這些只給舊首頁、籌備委員會網站用，新年度不再複製；去年的資料留著。
  it("舊首頁與籌備委員會的內容不複製，去年的照樣留著", async () => {
    await lastYear();
    must(await admin.from("committee_texts").insert({ conference_id: sourceId, introduction: "大會簡介" }));
    must(await admin.from("committee_links").insert({ conference_id: sourceId, position: 1, title: "連結", url: "https://example.com/" }));
    const tables = [
      "faqs",
      "custom_blocks",
      "highlights",
      "highlight_venues",
      "highlight_venue_team",
      "highlight_people",
      "agenda_items",
      "agenda_item_parts",
      "agenda_item_venues",
      "committee_texts",
      "committee_links",
    ];
    const count = async (table: string, conferenceId: string) =>
      (await admin.from(table).select("*", { count: "exact", head: true }).eq("conference_id", conferenceId)).count;
    const before = await Promise.all(tables.map((table) => count(table, sourceId)));

    const id = await copied();

    expect(Object.fromEntries(await Promise.all(tables.map(async (table) => [table, await count(table, id)])))).toEqual(
      Object.fromEntries(tables.map((table) => [table, 0])),
    );
    expect(await Promise.all(tables.map((table) => count(table, sourceId)))).toEqual(before);
    expect(before.every((rows) => rows! > 0)).toBe(true);
    const conference = must(
      await admin
        .from("conferences")
        .select("theme_scripture_zh, welcome_zh, welcome_signature_zh, admin_line_id, hero_alt_zh")
        .eq("id", id)
        .single(),
    );
    expect(conference).toEqual({
      theme_scripture_zh: "",
      welcome_zh: "",
      welcome_signature_zh: "",
      admin_line_id: null,
      hero_alt_zh: "",
    });
  });

  it("報名沒有被複製，新年度的名額都是空的", async () => {
    await lastYear();

    await switchedTo(await copied());

    expect((await listRegistrations(headAdmin, "")).total).toBe(0);
  });

  it("場地沿用同一個固定識別", async () => {
    await lastYear();

    const id = await copied();

    const siteKeys = async (conferenceId: string) =>
      must(await admin.from("venues").select("site_key").eq("conference_id", conferenceId)).map((venue) => venue.site_key);
    expect(await siteKeys(id)).toEqual(await siteKeys(sourceId));
  });

  it("場地的 LINE 群組連結不複製（每年群組不同）", async () => {
    await lastYear();
    must(
      await admin
        .from("venues")
        .update({ volunteer_line_url: "https://line.me/R/ti/g/a", choir_line_url: "https://line.me/R/ti/g/b" })
        .eq("conference_id", sourceId),
    );

    const id = await copied();

    const venues = must(await admin.from("venues").select("volunteer_line_url, choir_line_url").eq("conference_id", id));
    expect(venues.length).toBeGreaterThan(0);
    for (const venue of venues) expect(venue).toEqual({ volunteer_line_url: null, choir_line_url: null });
  });

  it("新年度還沒開放報名，課程可以照常調整", async () => {
    await lastYear();
    await switchedTo(await copied());
    const programme = (await getProgramme(headAdmin))!;
    const session = programme.venues[0].sessions[1];

    const { error } = await headAdmin.from("sessions").delete().eq("id", session.id);

    expect(error).toBeNull();
  });

  it("新年度出現在年度列表，時程時間點是空的，還不是目前年度", async () => {
    const id = await copied();

    const years = await listConferences(headAdmin);
    expect(years.map((year) => [year.year, year.isCurrent])).toEqual(
      expect.arrayContaining([
        [2100, false],
        [2099, true],
      ]),
    );
    expect(years.find((year) => year.id === id)).toMatchObject({
      year: 2100,
      conferenceDate: "2100-05-15",
      announceAt: null,
      registrationOpensAt: null,
      registrationClosesAt: null,
    });
  });

  it("午餐照片各自複製，之後換掉新年度的照片，去年的還在", async () => {
    const venue = must(
      await admin.from("venues").insert({ conference_id: sourceId, region: "north", name_zh: "台北金華教堂" }).select("id").single(),
    ).id;
    const lunch = must(
      await admin.from("lunch_options").insert({ conference_id: sourceId, venue_id: venue, name_zh: "素食便當" }).select("id").single(),
    ).id;
    const original = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
    const uploaded = await replaceLunchPhoto(headAdmin, lunch, original);
    if (!uploaded.ok || !uploaded.path) throw new Error("上傳失敗");

    const id = await copied();

    const copy = must(await admin.from("lunch_options").select("id, photo_path").eq("conference_id", id).eq("name_zh", "素食便當").single());
    expect(copy.photo_path).toMatch(new RegExp(`^${id}/`));
    expect(copy.photo_path).not.toBe(uploaded.path);
    if (!copy.photo_path) throw new Error("沒有複製午餐照片");
    const bytes = async (path: string) => {
      const file = must(await admin.storage.from("lunch-photos").download(path));
      if (!file) throw new Error("下載不到午餐照片");
      return new Uint8Array(await file.arrayBuffer());
    };
    expect(await bytes(copy.photo_path)).toEqual(await bytes(uploaded.path));

    const replaced = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])], { type: "image/png" });
    expect((await replaceLunchPhoto(headAdmin, copy.id, replaced)).ok).toBe(true);
    expect(await bytes(uploaded.path)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  });

  it("一張午餐照片拷不過時，其餘照樣拷，失敗的那張沒有路徑，年度仍然建立", async () => {
    const venue = must(
      await admin.from("venues").insert({ conference_id: sourceId, region: "north", name_zh: "台北金華教堂" }).select("id").single(),
    ).id;
    const keptLunch = must(
      await admin.from("lunch_options").insert({ conference_id: sourceId, venue_id: venue, name_zh: "素食便當" }).select("id").single(),
    ).id;
    const droppedLunch = must(
      await admin.from("lunch_options").insert({ conference_id: sourceId, venue_id: venue, name_zh: "葷食便當" }).select("id").single(),
    ).id;
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
    const kept = await replaceLunchPhoto(headAdmin, keptLunch, png);
    const dropped = await replaceLunchPhoto(headAdmin, droppedLunch, png);
    if (!kept.ok || !kept.path || !dropped.ok || !dropped.path) throw new Error("上傳失敗");
    must(await admin.storage.from("lunch-photos").remove([dropped.path]));

    const result = await copyConference(missingPhotoFirst(headAdmin, dropped.path), {
      sourceConferenceId: sourceId,
      year: "2100",
      conferenceDate: "2100-05-15",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rows = must(
      await admin.from("lunch_options").select("name_zh, photo_path").eq("conference_id", result.conferenceId),
    );
    const keptCopy = rows.find((row) => row.name_zh === "素食便當");
    const droppedCopy = rows.find((row) => row.name_zh === "葷食便當");
    expect(droppedCopy?.photo_path).toBeNull();
    expect(keptCopy?.photo_path).toMatch(new RegExp(`^${result.conferenceId}/`));
    const file = must(await admin.storage.from("lunch-photos").download(keptCopy!.photo_path!));
    if (!file) throw new Error("下載不到午餐照片");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const original = must(await admin.storage.from("lunch-photos").download(kept.path));
    if (!original) throw new Error("下載不到去年的午餐照片");
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  });

  it("讀不到午餐照片複製清單時，新年度的照片路徑都清掉，年度仍然建立", async () => {
    const venue = must(
      await admin.from("venues").insert({ conference_id: sourceId, region: "north", name_zh: "台北金華教堂" }).select("id").single(),
    ).id;
    const lunch = must(
      await admin.from("lunch_options").insert({ conference_id: sourceId, venue_id: venue, name_zh: "素食便當" }).select("id").single(),
    ).id;
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
    const uploaded = await replaceLunchPhoto(headAdmin, lunch, png);
    if (!uploaded.ok || !uploaded.path) throw new Error("上傳失敗");

    const db = databaseClient();
    try {
      await db`revoke execute on function public.lunch_photo_copy_plan(uuid) from authenticated`;
      const result = await copyConference(headAdmin, { sourceConferenceId: sourceId, year: "2100", conferenceDate: "2100-05-15" });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const copy = must(
        await admin.from("lunch_options").select("photo_path").eq("conference_id", result.conferenceId).eq("name_zh", "素食便當").single(),
      );
      expect(copy.photo_path).toBeNull();
      const original = must(await admin.storage.from("lunch-photos").download(uploaded.path));
      if (!original) throw new Error("下載不到去年的午餐照片");
      expect(new Uint8Array(await original.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    } finally {
      await db`grant execute on function public.lunch_photo_copy_plan(uuid) to authenticated`;
      await db.end();
    }
  });
});

describe("建立第一個年度", () => {
  /**
   * 在一個還沒有任何年度大會的資料庫裡，以 `staff` 的身分做 `work`，做完一定復原，不動到其他測試的資料。
   * 共用的測試資料庫本來就有年度，所以在交易裡先刪光，最後不提交；`work` 失敗時也一樣不提交。
   */
  async function inEmptyDatabase(staff: SupabaseClient, work: (tx: TransactionSql) => Promise<void>) {
    const userId = must(await staff.auth.getUser()).user.id;
    const db = databaseClient();
    const rollback = new Error("rollback");
    try {
      await db.begin(async (tx) => {
        await tx`delete from public.conferences`;
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
        await work(tx);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await db.end();
    }
  }

  it("沒有任何年度時，總管理員建立空白年度：時程空著、不是目前年度、沒有場地，可以填時程設為目前年度", async () => {
    await inEmptyDatabase(headAdmin, async (tx) => {
      const [{ id }] = await tx<{ id: string }[]>`select public.create_first_conference(2100, '2100-05-15') as id`;

      const rows = await tx`select id, year, conference_date::text, is_current, announce_at, registration_opens_at,
        registration_closes_at from public.conferences`;
      expect(rows).toEqual([
        {
          id,
          year: 2100,
          conference_date: "2100-05-15",
          is_current: false,
          announce_at: null,
          registration_opens_at: null,
          registration_closes_at: null,
        },
      ]);
      expect(await tx`select id from public.venues where conference_id = ${id}`).toHaveLength(0);

      const now = Date.now();
      await tx`select public.set_current_conference(${id}, ${new Date(now - DAY)}, ${new Date(now + DAY)},
        ${new Date(now + 2 * DAY)})`;
      expect(await tx`select year from public.conferences where is_current`).toEqual([{ year: 2100 }]);
    });
  });

  it("已經有年度時不能建立，要複製去年", async () => {
    const result = await createFirstConference(headAdmin, { year: "2100", conferenceDate: "2100-05-15" });

    expect(result).toEqual({ ok: false, error: "conferences_exist" });
    expect((await listConferences(headAdmin)).map((year) => year.year)).not.toContain(2100);
  });

  it("課務組、報報組、訪客不能建立", async () => {
    for (const client of [courseTeam, registrationTeam, anonClient()]) {
      const result = await createFirstConference(client, { year: "2100", conferenceDate: "2100-05-15" });
      expect(result).toEqual({ ok: false, error: "not_admin" });
    }
  });

  it("沒有任何年度時，課務組也不能建立", async () => {
    await inEmptyDatabase(courseTeam, async (tx) => {
      await expect(tx`select public.create_first_conference(2100, '2100-05-15')`).rejects.toThrow("not_admin");
    });
  });

  it.each(["", "99", "20a0", "1999"])("年度「%s」看不懂", async (year) => {
    const result = await createFirstConference(headAdmin, { year, conferenceDate: "2100-05-15" });
    expect(result).toEqual({ ok: false, error: "year_invalid" });
  });

  it.each(["", "2100-02-30"])("大會日期「%s」沒填或不存在", async (conferenceDate) => {
    const result = await createFirstConference(headAdmin, { year: "2100", conferenceDate });
    expect(result).toEqual({ ok: false, error: "date_invalid" });
  });

  it("大會日期不在那一年", async () => {
    const result = await createFirstConference(headAdmin, { year: "2100", conferenceDate: "2099-05-15" });
    expect(result).toEqual({ ok: false, error: "date_not_in_year" });
  });
});

describe("切換目前年度", () => {
  it("新年度填好時程後設為目前年度，首頁顯示新年度，去年變成舊年度", async () => {
    const id = await copied();

    const result = await setCurrentConference(headAdmin, {
      conferenceId: id,
      announceAt: taipei(-DAY),
      registrationOpensAt: taipei(DAY),
      registrationClosesAt: taipei(2 * DAY),
    });

    expect(result).toEqual({ ok: true });
    expect(await getCurrentConference(anonClient(), new Date())).toMatchObject({ year: 2100, phase: "upcoming" });
    const years = await listConferences(headAdmin);
    expect(years.find((year) => year.id === sourceId)?.isCurrent).toBe(false);
  });

  it("時程還空著又沒填時不能切換，目前年度不變", async () => {
    const id = await copied();

    const result = await setCurrentConference(headAdmin, {
      conferenceId: id,
      announceAt: taipei(-DAY),
      registrationOpensAt: "",
      registrationClosesAt: taipei(2 * DAY),
    });

    expect(result).toEqual({ ok: false, error: "schedule_incomplete" });
    expect(await getCurrentConference(anonClient(), new Date())).toMatchObject({ year: 2099 });
  });

  it("時間不依序時不能切換", async () => {
    const id = await copied();

    const result = await setCurrentConference(headAdmin, {
      conferenceId: id,
      announceAt: taipei(-DAY),
      registrationOpensAt: taipei(3 * DAY),
      registrationClosesAt: taipei(2 * DAY),
    });

    expect(result).toEqual({ ok: false, error: "schedule_order" });
    expect(await getCurrentConference(anonClient(), new Date())).toMatchObject({ year: 2099 });
  });

  it("切回時程已填好的舊年度時不必再填，原本的時程不變", async () => {
    const id = await copied();
    const before = (await listConferences(headAdmin)).find((year) => year.id === sourceId)!;
    await switchedTo(id);

    const result = await setCurrentConference(headAdmin, { conferenceId: sourceId });

    expect(result).toEqual({ ok: true });
    const after = (await listConferences(headAdmin)).find((year) => year.id === sourceId)!;
    expect(after).toEqual({ ...before, isCurrent: true });
  });
});

describe("只有總管理員能管理年度", () => {
  it("課務組、報報組不能複製年度", async () => {
    for (const staff of [courseTeam, registrationTeam]) {
      const result = await copyConference(staff, { sourceConferenceId: sourceId, year: "2100", conferenceDate: "2100-05-15" });
      expect(result).toEqual({ ok: false, error: "not_admin" });
    }
    expect((await listConferences(headAdmin)).map((year) => year.year)).not.toContain(2100);
  });

  it("課務組、報報組不能切換目前年度", async () => {
    const id = await copied();

    for (const staff of [courseTeam, registrationTeam]) {
      const result = await setCurrentConference(staff, {
        conferenceId: id,
        announceAt: taipei(-DAY),
        registrationOpensAt: taipei(DAY),
        registrationClosesAt: taipei(2 * DAY),
      });
      expect(result).toEqual({ ok: false, error: "not_admin" });
    }
    expect(await getCurrentConference(anonClient(), new Date())).toMatchObject({ year: 2099 });
  });

  it("課務組、報報組看得到所有年度，好選舊年度看名單", async () => {
    await copied();

    for (const staff of [courseTeam, registrationTeam]) {
      expect((await listConferences(staff)).map((year) => year.year)).toEqual(expect.arrayContaining([2100, 2099]));
    }
  });
});

describe("複製時填錯", () => {
  it("年度已經有了", async () => {
    const result = await copyConference(headAdmin, { sourceConferenceId: sourceId, year: "2099", conferenceDate: "2099-06-01" });
    expect(result).toEqual({ ok: false, error: "year_taken" });
  });

  it.each(["", "99", "20a0", "1999"])("年度「%s」看不懂", async (year) => {
    const result = await copyConference(headAdmin, { sourceConferenceId: sourceId, year, conferenceDate: "2100-05-15" });
    expect(result).toEqual({ ok: false, error: "year_invalid" });
  });

  it("大會日期不在新年度那一年", async () => {
    const result = await copyConference(headAdmin, { sourceConferenceId: sourceId, year: "2100", conferenceDate: "2099-05-15" });
    expect(result).toEqual({ ok: false, error: "date_not_in_year" });
  });

  it("日期不存在", async () => {
    const result = await copyConference(headAdmin, { sourceConferenceId: sourceId, year: "2100", conferenceDate: "2100-02-30" });
    expect(result).toEqual({ ok: false, error: "date_invalid" });
  });
});

type Database = ReturnType<typeof databaseClient>;

/** 開一個交易做完 `work` 後先不提交，等 release() 才提交。失敗時 release() 也要呼叫，交易才會結束、放開鎖。 */
function holdOpen(client: Database, work: (tx: TransactionSql) => Promise<unknown>) {
  let release!: () => void;
  const mayCommit = new Promise<void>((resolve) => (release = resolve));
  let started!: (pid: number) => void;
  let failed!: (error: unknown) => void;
  const pid = new Promise<number>((resolve, reject) => ((started = resolve), (failed = reject)));
  const done = client.begin(async (tx) => {
    await work(tx);
    const [{ pid }] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
    started(pid);
    await mayCommit;
  });
  done.catch(failed);
  return { pid, release, done };
}

/** 正在等 `pid` 放開鎖的連線。 */
async function waitingFor(watcher: Database, pid: number): Promise<number[]> {
  const rows = await watcher<{ pid: number }[]>`
    select pid from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))`;
  return rows.map((row) => row.pid);
}

async function waitUntil(message: string, condition: () => Promise<boolean>) {
  for (let waited = 0; !(await condition()); waited += 50) {
    if (waited > 10_000) throw new Error(message);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("切換目前年度時有人正在報名", () => {
  let venueId: string;
  let lunchId: string;
  let registrationId: string;

  // 2099 報名中：一個場地、一個午餐、一筆報名。
  beforeEach(async () => {
    venueId = must(
      await admin.from("venues").insert({ conference_id: sourceId, region: "north", name_zh: "台北金華教堂" }).select("id").single(),
    ).id;
    lunchId = must(
      await admin.from("lunch_options").insert({ conference_id: sourceId, venue_id: venueId, name_zh: "素食便當" }).select("id").single(),
    ).id;
    must(
      await admin
        .from("conferences")
        .update({ registration_opens_at: new Date(Date.now() - DAY).toISOString() })
        .eq("id", sourceId),
    );
    registrationId = must(
      await admin
        .from("registrations")
        .insert({
          conference_id: sourceId,
          venue_id: venueId,
          stake_id: stakeId,
          ward_id: wardId,
          name: "已報名的",
          phone: "0911111111",
          portrait_consented_at: new Date().toISOString(),
          locale: "zh",
        })
        .select("id")
        .single(),
    ).id;
  });

  const input = (): RegistrationInput => ({
    name: "新報名的",
    phone: "0922222222",
    noPhone: false,
    email: "",
    lineId: "",
    stakeId,
    wardId,
    venueId,
    courseIds: [],
    lunchOptionId: lunchId,
    choirPart: null,
    services: [],
    printedHandbook: false,
    portraitConsent: true,
    role: "attendee",
  });
  const lookup = { name: "已報名的", phoneOrNumber: "0911111111" };

  // 先鎖住報名會碰到的那一列，讓報名讀完目前年度之後卡在那裡；這時才開始切換。
  it.each([
    ["送出報名", "lunch_options", () => lunchId, () => submitRegistration(serverClient(), input(), "zh")],
    [
      "修改報名",
      "registrations",
      () => registrationId,
      () => updateRegistration(serverClient(), { registrationId, lookup, changes: { ...input(), phone: "0911111111", lunchOptionId: null } }),
    ],
    ["取消報名", "registrations", () => registrationId, () => cancelRegistration(serverClient(), { registrationId, lookup })],
  ] as const)("%s做到一半時，切換要等它做完，報名照樣算在原本的年度", async (_, table, rowId, act) => {
    const id = await copied();
    const [holder, watcher] = [databaseClient(), databaseClient()];
    const holding = holdOpen(holder, (tx) => tx`select 1 from ${tx(`public.${table}`)} where id = ${rowId()} for update`);
    let switching: Promise<unknown> = Promise.resolve();
    try {
      const holderPid = await holding.pid;
      const acting = act();
      let actPid: number | undefined;
      await waitUntil("報名沒有卡在那一列", async () => {
        [actPid] = await waitingFor(watcher, holderPid);
        return actPid !== undefined;
      });

      switching = switchedTo(id);
      await waitUntil("切換沒有等做到一半的報名", async () => (await waitingFor(watcher, actPid!)).length === 1);
      holding.release();

      expect(await acting).toMatchObject({ ok: true });
      await switching;
      expect((await listRegistrations(headAdmin, "", 2099)).total).toBeGreaterThan(0);
    } finally {
      holding.release();
      await Promise.all([holding.done.catch(() => {}), switching.catch(() => {})]);
      await Promise.all([holder.end(), watcher.end()]);
    }
  }, 30_000);

  it("切換之後才送出的舊年度報名表，不會寫進舊年度", async () => {
    await switchedTo(await copied());

    const result = await submitRegistration(serverClient(), input(), "zh");

    expect(result.ok).toBe(false);
    expect((await listRegistrations(headAdmin, "", 2099)).items.map((item) => item.name)).toEqual(["已報名的"]);
  });
});
