import type { SupabaseClient } from "@supabase/supabase-js";
import { CHOIR_PARTS, SERVICES, type ChoirPart, type Service } from "./registration";
import type { Region, StaffScope } from "./staff";

/*
 * 後台統計（#19）：只計有效報名（已取消的不計）。人數由資料庫的 registration_counts 以登入的工作人員身分算，
 * 範圍和報名名單一樣由權限規則決定（ADR 0004）；這裡只把名稱、容量接上去。
 */

export type OptionStatistics = {
  id: string;
  name: string;
  count: number;
  /** 容量；null 表示不限。 */
  capacity: number | null;
  /** 總管理員停止了這個選項的報名（GLOSSARY「停止報名」）。 */
  stopped: boolean;
};

export type CourseStatistics = {
  id: string;
  title: string;
  count: number;
  capacity: number | null;
  stopped: boolean;
};

export type VenueStatistics = {
  id: string;
  name: string;
  region: Region;
  count: number;
  sessions: {
    id: string;
    name: string;
    courses: CourseStatistics[];
    /** 這個場次選「不選課」的人數（例如午后動態不參加的人）。 */
    noCourse: number;
  }[];
  lunches: OptionStatistics[];
  /** 選「不需要」午餐的人數。 */
  noLunch: number;
};

export type StakeStatistics = {
  id: string;
  name: string;
  count: number;
  /** 有人報名的支會。 */
  wards: { id: string; name: string; count: number }[];
};

export type Statistics = {
  total: number;
  /** 年度大會的所有場地，依顯示順序，沒人報名的也列出。 */
  venues: VenueStatistics[];
  /** 有人報名的支聯會（含停用的），依顯示順序。 */
  stakes: StakeStatistics[];
  choir: Record<ChoirPart, number>;
  services: Record<Service, number>;
  printedHandbook: number;
};

/** 某個年度大會、自己範圍內的統計。 */
export async function getStatistics(supabase: SupabaseClient, conferenceId: string): Promise<Statistics> {
  const [counts, venues, sessions, courses, lunches] = await Promise.all([
    supabase.rpc("registration_counts", { p_conference_id: conferenceId }),
    supabase.from("venues").select("id, name_zh, region").eq("conference_id", conferenceId).order("position"),
    supabase.from("sessions").select("id, venue_id, name_zh").eq("conference_id", conferenceId).order("position"),
    supabase
      .from("courses")
      .select("id, session_id, title_zh, capacity, registration_stopped")
      .eq("conference_id", conferenceId)
      .order("position"),
    supabase
      .from("lunch_options")
      .select("id, venue_id, name_zh, capacity, registration_stopped")
      .eq("conference_id", conferenceId)
      .order("position"),
  ]);
  for (const result of [counts, venues, sessions, courses, lunches]) {
    if (result.error) throw result.error;
  }

  const rows = counts.data as CountRow[];
  const tally = new Map<string, number>();
  for (const row of rows) tally.set(`${row.kind}:${row.key ?? ""}`, row.count);
  const count = (kind: string, key = "") => tally.get(`${kind}:${key}`) ?? 0;

  const option = (
    row: { id: string; name: string; capacity: number | null; registration_stopped: boolean },
    kind: string,
  ): OptionStatistics => ({
    id: row.id,
    name: row.name,
    count: count(kind, row.id),
    capacity: row.capacity,
    stopped: row.registration_stopped,
  });

  return {
    total: count("total"),
    venues: venues.data!.map((venue) => {
      const venueCount = count("venue", venue.id);
      const venueLunches = lunches
        .data!.filter((lunch) => lunch.venue_id === venue.id)
        .map((lunch) => option({ ...lunch, name: lunch.name_zh }, "lunch"));
      return {
        id: venue.id,
        name: venue.name_zh,
        region: venue.region,
        count: venueCount,
        sessions: sessions
          .data!.filter((session) => session.venue_id === venue.id)
          .map((session) => {
            const sessionCourses = courses
              .data!.filter((course) => course.session_id === session.id)
              .map((course) => ({
                id: course.id,
                title: course.title_zh,
                count: count("course", course.id),
                capacity: course.capacity,
                stopped: course.registration_stopped,
              }));
            return {
              id: session.id,
              name: session.name_zh,
              courses: sessionCourses,
              noCourse: venueCount - sum(sessionCourses),
            };
          }),
        lunches: venueLunches,
        noLunch: venueCount - sum(venueLunches),
      };
    }),
    stakes: inOrder(rows.filter((row) => row.kind === "stake")).map((stake) => ({
      id: stake.key!,
      name: stake.name!,
      count: stake.count,
      wards: inOrder(rows.filter((row) => row.kind === "ward" && row.parent === stake.key)).map((ward) => ({
        id: ward.key!,
        name: ward.name!,
        count: ward.count,
      })),
    })),
    choir: Object.fromEntries(CHOIR_PARTS.map((part) => [part, count("choir", part)])) as Record<ChoirPart, number>,
    services: Object.fromEntries(SERVICES.map((service) => [service, count("service", service)])) as Record<
      Service,
      number
    >,
    printedHandbook: count("handbook"),
  };
}

/** registration_counts 的一項。支聯會、支會另有名稱、顯示順序，支會的 parent 是所屬支聯會。 */
type CountRow = { kind: string; key?: string; count: number; name?: string; parent?: string; position?: number };

/** 依顯示順序、再依名稱排，和支聯會、支會名單一樣。 */
function inOrder(rows: CountRow[]): CountRow[] {
  return rows.toSorted((a, b) => a.position! - b.position! || a.name!.localeCompare(b.name!));
}

/**
 * 課程、午餐的「已報／容量」；不限人數的只顯示已報人數。
 * 只計得到部分報名（`partial`，見 venuesInView）時不列容量，免得額滿的課看起來還有很多名額。
 */
export function formatUsage(option: Pick<OptionStatistics, "count" | "capacity">, partial: boolean): string {
  if (partial) return String(option.count);
  return option.capacity === null ? `${option.count}（不限）` : `${option.count}／${option.capacity}`;
}

/** 已報到容量的幾成算「快滿」。 */
export const ALMOST_FULL_RATIO = 0.8;

/**
 * 統計頁每個課程、午餐的報名程度：`percent` 是進度條要畫幾 %（超收也只畫滿），
 * `level` 是要標「已滿」（含超收）還是「快滿」。
 * 不限人數、或只計得到部分報名（`partial`）時沒有容量可比，兩者都是 null。
 */
export function usageLevel(
  option: Pick<OptionStatistics, "count" | "capacity">,
  partial: boolean,
): { percent: number | null; level: "full" | "almostFull" | null } {
  if (partial || option.capacity === null) return { percent: null, level: null };
  const { count, capacity } = option;
  if (count >= capacity) return { percent: 100, level: "full" };
  const ratio = count / capacity;
  return { percent: Math.round(ratio * 100), level: ratio >= ALMOST_FULL_RATIO ? "almostFull" : null };
}

/**
 * 場次名稱拆成名稱與時間，例如「第一場次 | 11:00-11:50 AM」→ 第一場次、11:00-11:50 AM，讓統計頁把時間另起一行。
 * 名稱裡沒有「|」或「｜」的，整個當名稱。
 */
export function splitSessionName(name: string): { name: string; time: string | null } {
  const match = name.match(/^(.*?)\s*[|｜]\s*(.+)$/);
  return match && match[1] ? { name: match[1], time: match[2] } : { name, time: null };
}

/**
 * 加入一人前後的人數，給後台超收前的確認提示，例如「名額 30 人，目前已報 30 人，加入後變成 31 人（超過名額 1 人）」。
 * 加入後沒超過（例如成對課程裡還有空位的那堂）不寫超過；名額不限只寫目前人數。
 */
export function joiningUsage({ count, capacity }: { count: number; capacity: number | null }): string {
  if (capacity === null) return `名額不限，目前已報 ${count} 人`;
  const over = count + 1 - capacity;
  return `名額 ${capacity} 人，目前已報 ${count} 人，加入後變成 ${count + 1} 人${over > 0 ? `（超過名額 ${over} 人）` : ""}`;
}

/**
 * 後台超收前的確認提示（#17）：額滿或已停止報名（#33）的課程、午餐各一句（見 joiningUsage），
 * 已停止的另外寫出來。
 * 依場地、場次內的順序；不認得的 id 略過。成對課程的另一堂也會列出（一堂額滿，兩堂一起確認），
 * 但修改時她原本已佔的選項（heldIds）不列出：加入後人數不變。
 */
export function describeFullOptions(statistics: Statistics, fullIds: string[], heldIds: string[] = []): string[] {
  // 她原本已佔的不會多一人（成對課程補列的另一堂可能是），不列出。
  const ids = fullIds.filter((id) => !heldIds.includes(id));
  const line = (noun: string, name: string, option: CourseStatistics | OptionStatistics) =>
    `${noun}「${name}」：${option.stopped ? "已停止報名，" : ""}${joiningUsage(option)}`;
  return statistics.venues.flatMap((venue) => [
    ...venue.sessions
      .flatMap((session) => session.courses)
      .filter((course) => ids.includes(course.id))
      .map((course) => line("課程", course.title, course)),
    ...venue.lunches.filter((lunch) => ids.includes(lunch.id)).map((lunch) => line("午餐", lunch.name, lunch)),
  ]);
}

function sum(options: { count: number }[]): number {
  return options.reduce((total, item) => total + item.count, 0);
}

/**
 * 統計頁要列出的場地。總管理員與全區的課務組、報報組看全部；課務組看該區的場地；
 * 報報組看該區的場地，加上有該區支聯會姐妹報名的別區場地。
 * `partial` 表示這個場地只計得到本區支聯會的姐妹，課程、午餐的人數不是全部。
 * 只決定怎麼顯示；數得到哪些報名已由資料庫決定。
 */
export function venuesInView<T extends { region: Region; count: number }>(
  venues: T[],
  staff: StaffScope,
): (T & { partial: boolean })[] {
  return venues
    .filter(
      (venue) =>
        staff.region === null ||
        venue.region === staff.region ||
        (staff.role === "registration_team" && venue.count > 0),
    )
    .map((venue) => ({ ...venue, partial: staff.region !== null && venue.region !== staff.region }));
}
