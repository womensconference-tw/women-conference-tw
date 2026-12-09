import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { messages } from "@/lib/i18n/messages";
import { CHOIR_PARTS, SERVICES } from "@/lib/registration";
import { REGION_LABELS } from "@/lib/staff";
import {
  formatUsage,
  getStatistics,
  splitSessionName,
  usageLevel,
  venuesInView,
  type CourseStatistics,
  type OptionStatistics,
  type VenueStatistics,
} from "@/lib/statistics";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { listConferences } from "@/lib/years";
import { getCurrentStaff } from "../../current-staff";
import { buttonClass, inputClass } from "../../ui";
import { SubmitButton } from "../../submit-button";

export const metadata: Metadata = { title: "統計" };

const labels = messages.zh.register;

/**
 * 統計：自己範圍內的有效報名人數，依場地、支聯會、支會、課程、午餐等分列。範圍由資料庫決定。
 * 預設是目前年度，可以選年度看舊年度（範圍一樣）。
 */
export default async function StatisticsPage({ searchParams }: PageProps<"/staff/statistics">) {
  const supabase = await createClient();
  const me = await getCurrentStaff();
  // 版面和頁面同時執行，版面的導向擋不住這裡，自己也要檢查。
  if (!me) redirect("/staff/login");

  const { year: yearParam } = await searchParams;
  const years = await listConferences(supabase);
  // 沒選、或選的年度不在清單裡（網址被改過）時，是目前年度。
  const selected = years.find((year) => String(year.year) === yearParam) ?? years.find((year) => year.isCurrent);
  const statistics = selected ? await getStatistics(supabase, selected.id) : null;
  const scope = me.region ? REGION_LABELS[me.region] : me.role === "admin" ? null : "全區";
  const venues = statistics ? venuesInView(statistics.venues, me) : [];

  return (
    <main className="flex flex-col gap-6 xl:w-[72rem] xl:self-center">
      <h1 className="text-2xl font-bold">統計{selected && `（${selected.year} 年）`}</h1>
      {(years.length > 1 || (years.length > 0 && !selected)) && (
        <form className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-col gap-1 sm:w-48">
            <span className="font-semibold">年度</span>
            <select name="year" defaultValue={selected?.year} className={inputClass}>
              {years.map((year) => (
                <option key={year.id} value={year.year}>
                  {year.year} 年{year.isCurrent ? "（目前年度）" : ""}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton navigates pendingLabel="載入中…" className={cn(buttonVariants(), buttonClass, "font-bold")}>
            查看
          </SubmitButton>
        </form>
      )}

      {!statistics ? (
        <p>{years.length === 0 ? "還沒有年度大會。" : "還沒有設定目前年度，請選年度查看。"}</p>
      ) : (
        <>
          <p role="status">
            {scope ? `你負責${scope}，` : ""}只計有效報名，已取消的不計。共 <strong>{statistics.total}</strong> 人。
          </p>

          <Section title="各場地">
            <CountTable
              heading="場地"
              rows={venues.map((venue) => ({
                key: venue.id,
                label: venue.partial ? `${venue.name}（只計${scope}支聯會）` : venue.name,
                value: venue.count,
              }))}
            />
          </Section>

          <Section title="各支聯會、支會">
            {statistics.stakes.length === 0 ? (
              <p>還沒有人報名。</p>
            ) : (
              <CountTable
                heading="支聯會／支會"
                rows={statistics.stakes.flatMap((stake) => [
                  { key: stake.id, label: stake.name, value: stake.count, strong: true },
                  ...stake.wards.map((ward) => ({ key: ward.id, label: ward.name, value: ward.count, indent: true })),
                ])}
              />
            )}
          </Section>

          {venues.length > 1 && (
            <nav aria-label="跳到教堂" className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">課程與午餐：</span>
              {venues.map((venue) => (
                <a
                  key={venue.id}
                  href={`#venue-${venue.id}`}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  {venue.name}
                </a>
              ))}
            </nav>
          )}

          {venues.map((venue) => (
            <VenueCard key={venue.id} venue={venue} scope={scope} />
          ))}

          <Section title="服務意願與紙本手冊">
            <CountTable
              heading="項目"
              rows={[
                ...CHOIR_PARTS.map((part) => ({
                  key: part,
                  label: labels.choirWithPart(labels.choirParts[part]),
                  value: statistics.choir[part],
                })),
                ...SERVICES.map((service) => ({
                  key: service,
                  label: labels.serviceNames[service],
                  value: statistics.services[service],
                })),
                { key: "handbook", label: "要紙本手冊", value: statistics.printedHandbook },
              ]}
            />
          </Section>
        </>
      )}
    </main>
  );
}

/**
 * 一個教堂的課程與午餐：一張卡片，教堂名稱捲動時固定在上方；
 * 各場次與午餐在電腦上並排，手機上由上往下。
 */
function VenueCard({ venue, scope }: { venue: VenueStatistics & { partial: boolean }; scope: string | null }) {
  return (
    <section
      id={`venue-${venue.id}`}
      aria-labelledby={`venue-${venue.id}-title`}
      className="scroll-mt-4 rounded-lg border-2 border-card-outline"
    >
      <h2
        id={`venue-${venue.id}-title`}
        className="sticky top-0 z-10 flex flex-wrap items-baseline justify-between gap-x-4 rounded-t-lg border-b-2 border-card-outline bg-background px-4 py-3 text-2xl font-bold"
      >
        <span>{venue.name}：課程與午餐</span>
        <span className="text-base font-semibold">
          共 <span className="tabular-nums">{venue.count}</span> 人
        </span>
      </h2>
      <div className="flex flex-col gap-4 p-4">
        {venue.partial && (
          <p className="text-muted-foreground">別區教堂，只計{scope}支聯會的姐妹，不是全部，所以不列容量。</p>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          {venue.sessions.map((session) => {
            const { name, time } = splitSessionName(session.name);
            return (
              <OptionCard key={session.id} title={name} subtitle={time}>
                {session.courses.map((course) => (
                  <UsageRow key={course.id} label={course.title} option={course} partial={venue.partial} />
                ))}
                <RestRow label="不選課" value={session.noCourse} />
              </OptionCard>
            );
          })}
          {venue.lunches.length > 0 && (
            <OptionCard title="午餐">
              {venue.lunches.map((lunch) => (
                <UsageRow key={lunch.id} label={lunch.name} option={lunch} partial={venue.partial} />
              ))}
              <RestRow label="不需要" value={venue.noLunch} />
            </OptionCard>
          )}
        </div>
      </div>
    </section>
  );
}

/** 一個場次（或午餐）的選項清單，標題列加底色和其他區塊分開。 */
function OptionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string | null;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-lg border">
      <h3 className="rounded-t-lg bg-muted px-3 py-2">
        <span className="block text-lg font-bold">{title}</span>
        {subtitle && <span className="block font-semibold tabular-nums">{subtitle}</span>}
      </h3>
      <ul className="flex flex-col px-3">{children}</ul>
    </section>
  );
}

/**
 * 一堂課或一種午餐：名稱、已報／容量、進度條，快滿、已滿、已停止報名（GLOSSARY「停止報名」）用文字標出，不只靠顏色。
 */
function UsageRow({
  label,
  option,
  partial,
}: {
  label: string;
  option: CourseStatistics | OptionStatistics;
  partial: boolean;
}) {
  const { percent, level } = usageLevel(option, partial);
  return (
    <li className="flex flex-col gap-1.5 border-b py-2">
      <div className="flex items-start justify-between gap-3">
        <span>{label}</span>
        <span className="font-semibold whitespace-nowrap tabular-nums">{formatUsage(option, partial)}</span>
      </div>
      {percent !== null && (
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-border">
          <div
            className={cn("h-full rounded-full", level === "full" ? "bg-destructive" : "bg-foreground")}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {(level || option.stopped) && (
        <div className="flex flex-wrap gap-1.5 text-sm font-semibold">
          {level === "full" && <Badge className="border-destructive text-destructive">已滿</Badge>}
          {level === "almostFull" && <Badge className="border-foreground">快滿</Badge>}
          {option.stopped && <Badge className="border-transparent bg-muted">已停止報名</Badge>}
        </div>
      )}
    </li>
  );
}

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={cn("rounded-full border px-2 py-0.5", className)}>{children}</span>;
}

/** 「不選課」「不需要」：沒有容量，放在清單最後。 */
function RestRow({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2 text-muted-foreground">
      <span>{label}</span>
      <span className="font-semibold whitespace-nowrap tabular-nums">{value}</span>
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

type Row = { key: string; label: string; value: number | string; strong?: boolean; indent?: boolean };

function CountTable({ heading, rows }: { heading: string; rows: Row[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-xl border-collapse text-left">
        <thead>
          <tr className="border-b-2">
            <th className="p-2">{heading}</th>
            <th className="p-2 text-right whitespace-nowrap">人數</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b">
              <td className={cn("p-2", row.strong && "font-semibold", row.indent && "pl-6")}>{row.label}</td>
              <td className={cn("p-2 text-right whitespace-nowrap tabular-nums", row.strong && "font-semibold")}>
                {row.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
