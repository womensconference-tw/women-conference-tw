-- 課務組也可以負責全區（ADR 0004）：和報報組一樣，region 空值表示全區。
-- 全區課務組讀得到全部報名與每一區課程的教室，仍然只能看、不能改。

-- 總管理員不分區；課務組、報報組一區或全區（空值）。
alter table public.staff_members
  drop constraint staff_members_scope,
  add constraint staff_members_scope check (role <> 'admin' or region is null);

-- 角色與範圍要相符。不符合時丟出 scope_invalid。
create or replace function public.check_staff_scope(p_role text, p_region text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_role is null or p_role not in ('admin', 'course_team', 'registration_team')
    or (p_region is not null and p_region not in ('north', 'central', 'south'))
    or (p_role = 'admin' and p_region is not null)
  then
    raise exception 'scope_invalid';
  end if;
end;
$$;

revoke all on function public.check_staff_scope from public, anon, authenticated;

/*
 * 後台報名名單的範圍（ADR 0004）。只開放讀取，課務組與報報組都改不了任何資料。
 * - 總管理員、全區的課務組與報報組：全部。
 * - 課務組、報報組：報名該區教堂的報名。
 * - 報報組另外讀得到該區支聯會的姐妹報名別區教堂的報名。
 * 總管理員的 region 是空值，但她的角色不是課務組、報報組，不會因為下面幾條多讀到什麼（她本來就讀全部）。
 */
drop policy "Staff can read registrations in their scope" on public.registrations;

create policy "Staff can read registrations in their scope"
  on public.registrations for select
  to authenticated
  using (
    (select public.is_staff_admin())
    or exists (
      select 1
      from public.staff_members s
      where s.user_id = (select auth.uid())
        and (
          (s.role in ('course_team', 'registration_team') and s.region is null)
          or s.region = (select v.region from public.venues v where v.id = venue_id)
          or (s.role = 'registration_team' and s.region = (select st.region from public.stakes st where st.id = stake_id))
        )
    )
  );

-- 課務組看得到該區教堂課程的教室，全區的課務組看得到全部；報報組看不到。
drop policy "Course team can read classrooms in their region" on public.course_classrooms;

create policy "Course team can read classrooms in their region"
  on public.course_classrooms for select
  to authenticated
  using (
    exists (
      select 1
      from public.courses c
      join public.sessions se on se.id = c.session_id
      join public.venues v on v.id = se.venue_id
      join public.staff_members s on s.region is null or s.region = v.region
      where c.id = course_id
        and s.user_id = (select auth.uid())
        and s.role = 'course_team'
    )
  );
