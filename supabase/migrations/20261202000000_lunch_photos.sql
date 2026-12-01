-- 午餐照片（GLOSSARY「午餐照片」）：一份午餐至多一張，可有可無。
-- 總管理員上傳、更換、拿掉，報名開放後也行（午餐列的其他欄位本來就能改，見 lunch_options_locked_after_opening）。
-- 報名者只在選午餐時看到；路徑記在午餐上，檔案放在公開的存放空間，報名表用公開網址顯示。

alter table public.lunch_options
  add column photo_path text,
  add constraint lunch_options_photo_path_valid check (
    photo_path is null
    or photo_path ~ ('^' || conference_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$')
  );

-- 訪客的讀取是一欄一欄授權的（整張表的 select 沒有給 anon）。報名表要讀照片路徑。
grant select (photo_path) on table public.lunch_options to anon;

/*
 * 存放午餐照片的空間：任何人都能用公開網址讀（報名表要顯示），只有總管理員能上傳、刪除（ADR 0004）。
 * 只收 JPG、PNG、WebP，單張上限 5 MB，由存放空間本身擋下；上傳前也先檢查，好說明原因。
 * 圖片由瀏覽器直接上傳到這裡（不經過網站伺服器），所以權限一定要在這裡擋。
 * 每次上傳都是新的檔名，換圖之後瀏覽器不會拿到舊圖。
 */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lunch-photos', 'lunch-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "Admins can read lunch photos"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'lunch-photos' and public.is_staff_admin());

create policy "Admins can upload lunch photos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'lunch-photos' and public.is_staff_admin());

create policy "Admins can replace lunch photos"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'lunch-photos' and public.is_staff_admin())
  with check (bucket_id = 'lunch-photos' and public.is_staff_admin());

create policy "Admins can delete lunch photos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'lunch-photos' and public.is_staff_admin());

-- 複製年度時，新午餐的照片路徑指向新年度自己的檔案（檔名沿用新午餐的編號）。
-- 檔案本體由網站在 copy_conference 之後複製（lunch_photo_copy_plan）；兩邊因此各存一份。
create or replace function public.copy_conference(p_source_id uuid, p_year integer, p_conference_date date)
returns table (new_conference_id uuid, skipped_course_pairs integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_skipped integer;
begin
  if not public.is_staff_admin() then
    raise exception 'not_admin';
  end if;
  if not exists (select 1 from public.conferences where id = p_source_id) then
    raise exception 'not_found';
  end if;

  with
    -- 和 course_pairs_valid 同樣的規則：同場地、不同場次，依排序兩個場次中間沒有別的場次。
    kept_pairs as materialized (
      select p.first_course_id, p.second_course_id
      from public.course_pairs p
      join public.courses a on a.id = p.first_course_id
      join public.sessions sa on sa.id = a.session_id
      join public.courses b on b.id = p.second_course_id
      join public.sessions sb on sb.id = b.session_id
      where p.conference_id = p_source_id
        and sa.venue_id = sb.venue_id
        and sa.id <> sb.id
        and not exists (
          select 1 from public.sessions s
          where s.venue_id = sa.venue_id
            and (
              ((s.position, s.id) > (sa.position, sa.id) and (s.position, s.id) < (sb.position, sb.id))
              or ((s.position, s.id) > (sb.position, sb.id) and (s.position, s.id) < (sa.position, sa.id))
            )
        )
    ),
    conference as (
      insert into public.conferences (id, year, conference_date, start_time, end_time)
      select v_id, p_year, p_conference_date, start_time, end_time
      from public.conferences
      where id = p_source_id
    ),
    venues as (
      insert into public.venues (
        id, conference_id, site_key, position, region, name_zh, name_en, address_zh, address_en, features_zh, features_en
      )
      select extensions.uuid_generate_v5(v_id, id::text), v_id, site_key, row_number() over (order by position, id), region,
        name_zh, name_en, address_zh, address_en, features_zh, features_en
      from public.venues
      where conference_id = p_source_id
    ),
    sessions as (
      insert into public.sessions (id, conference_id, venue_id, position, name_zh, name_en)
      select extensions.uuid_generate_v5(v_id, id::text), v_id, extensions.uuid_generate_v5(v_id, venue_id::text),
        row_number() over (partition by venue_id order by position, id), name_zh, name_en
      from public.sessions
      where conference_id = p_source_id
    ),
    courses as (
      insert into public.courses (
        id, conference_id, session_id, position, title_zh, title_en, description_zh, description_en, capacity,
        speaker_zh, speaker_en
      )
      select extensions.uuid_generate_v5(v_id, id::text), v_id, extensions.uuid_generate_v5(v_id, session_id::text),
        row_number() over (partition by session_id order by position, id), title_zh, title_en, description_zh, description_en, capacity,
        speaker_zh, speaker_en
      from public.courses
      where conference_id = p_source_id
    ),
    classrooms as (
      insert into public.course_classrooms (course_id, classroom)
      select extensions.uuid_generate_v5(v_id, cc.course_id::text), cc.classroom
      from public.course_classrooms cc
      join public.courses c on c.id = cc.course_id
      where c.conference_id = p_source_id
    ),
    pairs as (
      insert into public.course_pairs (conference_id, first_course_id, second_course_id)
      select v_id, extensions.uuid_generate_v5(v_id, first_course_id::text),
        extensions.uuid_generate_v5(v_id, second_course_id::text)
      from kept_pairs
    ),
    lunches as (
      insert into public.lunch_options (
        id, conference_id, venue_id, position, name_zh, name_en, description_zh, description_en, capacity, photo_path
      )
      select extensions.uuid_generate_v5(v_id, id::text), v_id, extensions.uuid_generate_v5(v_id, venue_id::text),
        row_number() over (partition by venue_id order by position, id), name_zh, name_en, description_zh, description_en,
        capacity,
        case
          when photo_path is null then null
          else v_id::text || '/' || extensions.uuid_generate_v5(v_id, id::text)::text
            || substring(photo_path from '(\.(jpg|png|webp))$')
        end
      from public.lunch_options
      where conference_id = p_source_id
    )
  -- 上面的寫入不管有沒有被讀到都會執行。
  select (select count(*) from public.course_pairs where conference_id = p_source_id) - count(*)
  into v_skipped
  from kept_pairs;

  return query select v_id, v_skipped;
end;
$$;

-- 新年度午餐照片要從哪裡拷到哪裡。不是總管理員時什麼都不回，避免洩漏路徑。
create function public.lunch_photo_copy_plan(p_new_conference_id uuid)
returns table (source_path text, dest_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.photo_path, n.photo_path
  from public.lunch_options n
  join public.lunch_options o
    on n.id = extensions.uuid_generate_v5(p_new_conference_id, o.id::text)
  where n.conference_id = p_new_conference_id
    and o.photo_path is not null
    and n.photo_path is not null
    and public.is_staff_admin()
$$;

revoke all on function public.lunch_photo_copy_plan(uuid) from public, anon;
grant execute on function public.lunch_photo_copy_plan(uuid) to authenticated;
