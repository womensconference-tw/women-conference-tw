/*
 * 即席唱詩班多一個聲部：原本的 soprano 改稱「女高音1」，新增 soprano2「女高音2」。已存的資料不用改。
 * 課程的「說明」改當成「自備物品」：確認信多帶每門課的說明，提醒她要帶什麼。
 * 肖像使用授權改成可以不同意：不同意也能報名，portrait_consented_at 存 null；但一定要選同意或不同意。
 */
alter table public.registrations
  drop constraint registrations_choir_part_valid,
  add constraint registrations_choir_part_valid check (choir_part in ('soprano', 'soprano2', 'alto'));

-- 確認信的課程多帶說明（自備物品）。其他和 20261209000000 相同。
CREATE OR REPLACE FUNCTION public.begin_confirmation_email(p_registration_id uuid, p_kind text, p_submission_key uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_found jsonb;
  v_log_id uuid;
begin
  perform 1 from public.registrations where id = p_registration_id for share;

  select
    jsonb_build_object(
      'id', r.id, 'name', r.name, 'phone', r.phone, 'registration_number', r.registration_number,
      'email', r.email, 'line_id', r.line_id, 'stake_id', r.stake_id, 'ward_id', r.ward_id,
      'venue_id', r.venue_id,
      -- 取消後選課紀錄仍保留，取消信也列得出原本的課程。
      'course_ids', array(
        select rc.course_id from public.registration_courses rc where rc.registration_id = r.id
      ),
      'lunch_option_id', r.lunch_option_id,
      'choir_part', r.choir_part, 'services', r.services, 'printed_handbook', r.printed_handbook,
      'role', r.role, 'locale', r.locale, 'created_at', r.created_at,
      'conference', jsonb_build_object(
        'year', c.year, 'conference_date', c.conference_date, 'start_time', c.start_time, 'end_time', c.end_time
      ),
      'stake_name_zh', s.name_zh, 'stake_name_en', s.name_en,
      'ward_name_zh', w.name_zh, 'ward_name_en', w.name_en,
      'venue', jsonb_build_object(
        'name_zh', v.name_zh, 'name_en', v.name_en,
        'volunteer_line_url', v.volunteer_line_url, 'choir_line_url', v.choir_line_url,
        -- 和報名表一樣，只列有開課的場次，依排序。
        'sessions', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', se.id, 'name_zh', se.name_zh, 'name_en', se.name_en,
              'courses', (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', co.id, 'title_zh', co.title_zh, 'title_en', co.title_en,
                    'description_zh', co.description_zh, 'description_en', co.description_en
                  )
                  order by co.position, co.id
                )
                from public.courses co where co.session_id = se.id
              )
            )
            order by se.position, se.id
          )
          from public.sessions se
          where se.venue_id = v.id and exists (select 1 from public.courses co where co.session_id = se.id)
        ), '[]'),
        'lunch_options', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', l.id, 'name_zh', l.name_zh, 'name_en', l.name_en)
            order by l.position, l.id
          )
          from public.lunch_options l where l.venue_id = v.id
        ), '[]'),
        -- 給還沒部署新版、仍在寄信的舊版網站用：沒有這一項，舊版寄不出信（取消信之後也不能補寄）。
        -- 新版不讀它，舊版網站都換掉之後可以移除。
        'afternoon_activities', '[]'::jsonb
      )
    )
  into v_found
  from public.registrations r
  join public.conferences c on c.id = r.conference_id
  join public.venues v on v.id = r.venue_id
  join public.stakes s on s.id = r.stake_id
  join public.wards w on w.id = r.ward_id
  where r.id = p_registration_id and r.email is not null and c.personal_data_cleared_at is null
    and (r.status = 'cancelled') = (p_kind = 'cancelled');

  if v_found is null then
    return '{}';
  end if;

  -- 取消信已經寄過（email_logs_one_cancellation），或這個送出編號的信已經寄過（email_logs_one_per_submission）就不寄。
  insert into public.email_logs (registration_id, kind, recipient, submission_key)
  values (p_registration_id, p_kind, v_found ->> 'email', p_submission_key)
  on conflict do nothing
  returning id into v_log_id;

  if v_log_id is null then
    return '{}';
  end if;
  return jsonb_build_object('log_id', v_log_id, 'registration', v_found);
end;
$function$
;


-- 不同意肖像使用授權的報名，同意時間是 null。以前的報名都已同意，不用改。
alter table public.registrations alter column portrait_consented_at drop not null;

-- 不同意也能報名；沒選（null）才擋下。其他和 20261106000001 相同。
CREATE OR REPLACE FUNCTION public.insert_registration(p_conference_id uuid, p_venue_id uuid, p_stake_id uuid, p_ward_id uuid, p_name text, p_phone text, p_email text, p_line_id text, p_portrait_consent boolean, p_locale text, p_course_ids uuid[], p_lunch_option_id uuid, p_choir_part text, p_services text[], p_printed_handbook boolean, p_role text, p_allow_full boolean)
 RETURNS registrations
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_course_ids uuid[] := coalesce(p_course_ids, '{}');
  v_number text;
  v_registration public.registrations;
begin
  -- 不同意也能報名（portrait_consented_at 存 null），但一定要選。
  if p_portrait_consent is null then
    raise exception 'portrait_consent_required';
  end if;

  -- 場地在支聯會之前檢查，和之前的順序一樣。
  if not exists (
    select 1 from public.venues where id = p_venue_id and conference_id = p_conference_id
  ) then
    raise exception 'venue_invalid';
  end if;

  if not exists (select 1 from public.stakes where id = p_stake_id and is_active) then
    raise exception 'stake_invalid';
  end if;

  if not exists (
    select 1 from public.wards where id = p_ward_id and stake_id = p_stake_id and is_active
  ) then
    raise exception 'ward_not_in_stake';
  end if;

  perform public.check_registration_choices(
    p_conference_id, p_venue_id, v_course_ids, p_lunch_option_id,
    case when p_allow_full
      then v_course_ids || array_remove(array[p_lunch_option_id], null)
      else '{}'
    end
  );

  -- 任何人都能直接呼叫送出的函式，所以這裡也用 trim_blank 去掉頭尾空白，存下的資料才跟經過報名服務的一致。
  -- 沒有電話時發 100000–999999 的報名編號（不以 0 開頭，免得抄寫時漏掉）；
  -- 同時有人抽到同一組時，唯一索引會擋下，換一組再試。
  -- 報名語言、身分類別不認得時，資料表的 registrations_locale_valid、registrations_role_valid 會擋下。
  loop
    if p_phone is null then
      v_number := (100000 + ('x' || lpad(encode(extensions.gen_random_bytes(4), 'hex'), 16, '0'))::bit(64)::bigint % 900000)::text;
    end if;
    begin
      insert into public.registrations (
        conference_id, venue_id, stake_id, ward_id, name, phone, registration_number, email, line_id,
        portrait_consented_at, lunch_option_id, choir_part, services, printed_handbook,
        locale, role
      ) values (
        p_conference_id, p_venue_id, p_stake_id, p_ward_id, public.trim_blank(p_name), p_phone, v_number,
        nullif(public.trim_blank(p_email), ''), nullif(public.trim_blank(p_line_id), ''),
        case when p_portrait_consent then now() end,
        p_lunch_option_id, p_choir_part, public.ordered_services(p_services),
        coalesce(p_printed_handbook, false), p_locale, p_role
      )
      returning * into v_registration;
      exit;
    exception when unique_violation then
      if p_phone is not null then
        raise;
      end if;
    end;
  end loop;

  insert into public.registration_courses (registration_id, venue_id, session_id, course_id)
  select v_registration.id, p_venue_id, session_id, id
  from public.courses
  where id = any(v_course_ids);

  return v_registration;
end;
$function$
;


/*
 * 修改報名時也能改同不同意肖像使用授權（前台、後台）。
 * 修改的函式最後多一個 p_portrait_consent，預設 null 表示保留原本的：先推這個 migration、
 * 舊版網站還沒換掉時，它送來的修改照樣成功、不動肖像使用授權。
 * 送出編號的比對內容（change_fingerprint）只有送來時才加上肖像使用授權，沒送來的和以前算出來的一樣。
 */
drop function public.change_fingerprint(text, text, text, uuid, uuid[], uuid, text, text[], boolean, text);

create function public.change_fingerprint(
  p_phone text, p_email text, p_line_id text, p_venue_id uuid, p_course_ids uuid[], p_lunch_option_id uuid,
  p_choir_part text, p_services text[], p_printed_handbook boolean, p_role text, p_portrait_consent boolean default null
)
returns text
language sql
immutable
set search_path = ''
as $$
  select public.submission_fingerprint(
    jsonb_build_object(
      'phone', p_phone, 'email', p_email, 'line_id', p_line_id, 'venue_id', p_venue_id,
      'course_ids', p_course_ids, 'lunch_option_id', p_lunch_option_id, 'choir_part', p_choir_part, 'services', p_services,
      'printed_handbook', p_printed_handbook, 'role', p_role
    )
    || case when p_portrait_consent is null then '{}'::jsonb else jsonb_build_object('portrait_consent', p_portrait_consent) end
  );
$$;

revoke all on function public.change_fingerprint from public, anon, authenticated, service_role;

-- 多收肖像使用授權。其他和 20261112000000_year_export_personal_data.sql 的版本相同。
drop function public.change_registration(
  public.registrations, uuid, text, text, text, uuid, uuid[], uuid, text, text[], boolean, text, boolean, boolean
);

CREATE FUNCTION public.change_registration(p_registration public.registrations, p_conference_id uuid, p_phone text, p_email text, p_line_id text, p_venue_id uuid, p_course_ids uuid[], p_lunch_option_id uuid, p_choir_part text, p_services text[], p_printed_handbook boolean, p_role text, p_allow_full boolean, p_require_open boolean, p_portrait_consent boolean DEFAULT NULL) RETURNS public.registrations
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_course_ids uuid[] := coalesce(p_course_ids, '{}');
  v_held_course_ids uuid[];
  v_registration public.registrations;
begin
  -- 已清除個資的報名不能再修改（清除後電話是空的，不先擋下的話會被當成電話不對）。
  if p_registration.personal_data_cleared_at is not null then
    raise exception 'personal_data_cleared';
  end if;

  -- 有沒有電話在報名時就決定了（有電話的不發報名編號）。
  if (p_registration.phone is null) <> (p_phone is null) then
    raise exception 'phone_invalid';
  end if;

  -- 她原本已佔的課程、午餐。修改中途換走又換回，送來的還是同一個，仍算她原本的位子。
  -- 先鎖住報名、再鎖選項；送出報名不碰既有的報名，所以順序不會和它互相卡住。
  v_held_course_ids := array(
    select course_id from public.registration_courses where registration_id = p_registration.id
  );
  perform public.check_registration_choices(
    p_conference_id, p_venue_id, v_course_ids, p_lunch_option_id,
    v_held_course_ids
      || array_remove(array[p_registration.lunch_option_id], null)
      || case when p_allow_full
        then v_course_ids || array_remove(array[p_lunch_option_id], null)
        else '{}'
      end
  );

  -- 該上的鎖都拿到了；排隊期間跨過截止的修改，這裡擋下。
  if p_require_open and not public.registration_open_now(p_conference_id) then
    raise exception 'registration_not_open';
  end if;

  -- 先拿掉不要的課（換場地時是全部），報名才能換到新的場地；沒換的課留著原本的紀錄。
  delete from public.registration_courses
  where registration_id = p_registration.id and course_id <> all(v_course_ids);

  -- 和送出報名一樣，用 trim_blank 去掉頭尾空白。
  update public.registrations
  set
    venue_id = p_venue_id,
    phone = p_phone,
    email = nullif(public.trim_blank(p_email), ''),
    line_id = nullif(public.trim_blank(p_line_id), ''),
    lunch_option_id = p_lunch_option_id,
    choir_part = p_choir_part,
    services = public.ordered_services(p_services),
    -- 沒送來就保留原本的選擇（報名服務會先擋下，不會發生）。
    printed_handbook = coalesce(p_printed_handbook, printed_handbook),
    role = coalesce(p_role, role),
    -- 肖像使用授權：沒送來（null）保留原本的；改成同意時記下現在，原本就同意的保留原本的時間；不同意存 null。
    portrait_consented_at = case
      when p_portrait_consent is null then portrait_consented_at
      when p_portrait_consent then coalesce(portrait_consented_at, now())
    end,
    updated_at = now()
  where id = p_registration.id
  returning * into v_registration;

  insert into public.registration_courses (registration_id, venue_id, session_id, course_id)
  select v_registration.id, p_venue_id, c.session_id, c.id
  from public.courses c
  where c.id = any(v_course_ids) and c.id <> all(v_held_course_ids);

  return v_registration;
end;
$$;

revoke all on function public.change_registration from public, anon, authenticated, service_role;

-- 多收肖像使用授權。其他和 20261129000000_registrant_chooses_role.sql 的版本相同。
drop function public.update_registration(
  uuid, text, text, text, text, text, text, uuid, uuid[], uuid, text, text[], boolean, uuid, text
);

create function public.update_registration(
  p_registration_id uuid,
  p_lookup_name text,
  p_lookup_phone text,
  p_lookup_registration_number text,
  p_phone text,
  p_email text,
  p_line_id text,
  p_venue_id uuid,
  p_course_ids uuid[] default '{}',
  p_lunch_option_id uuid default null,
  p_choir_part text default null,
  p_services text[] default '{}',
  p_printed_handbook boolean default null,
  p_submission_key uuid default null,
  p_role text default null,
  p_portrait_consent boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conference public.conferences;
  v_hash text;
  v_registration public.registrations;
  v_detail text;
begin
  perform public.reject_read_only();

  select * into v_conference from public.conferences where is_current for key share;
  if v_conference.id is null or not public.registration_open_now(v_conference.id) then
    raise exception 'registration_not_open';
  end if;

  v_hash := public.lookup_attempt_start(p_lookup_name);

  -- 鎖住這一筆：同一筆同時送出兩次修改（或修改與取消）時依序處理，後到的看到的是前一次改好的內容。
  select r.* into v_registration
  from public.registrations r
  where r.id = p_registration_id
    and r.conference_id = v_conference.id
    and public.lookup_name_key(r.name) = public.lookup_name_key(p_lookup_name)
    and (
      r.phone = p_lookup_phone or r.phone = p_phone
      or r.registration_number = p_lookup_registration_number
    )
  for update;
  if v_registration.id is null then
    perform public.lookup_attempt_failed(
      v_hash,
      (select count(distinct guess)::integer
        from unnest(array[p_lookup_phone, p_phone, p_lookup_registration_number]) as guess)
    );
    return '{}';
  end if;

  -- 從這裡起姓名與電話已經對上，不再丟出例外（見 20261019000000_cancel_registration.sql 開頭）。
  if v_registration.status <> 'registered' then
    return jsonb_build_object('error', 'registration_cancelled');
  end if;

  -- 中途出錯時，這個區塊裡寫入的全部撤銷（包括記下的送出編號），原本的報名完整保留，錯誤放在回傳值裡。
  -- 前台修改不能超收，要在報名期間；身分類別沒送來時保留原本的。用過的送出編號不再修改，回傳這一筆現在的內容。
  begin
    if public.claim_submission(
      p_submission_key,
      'update',
      public.change_fingerprint(
        p_phone, p_email, p_line_id, p_venue_id, p_course_ids, p_lunch_option_id, p_choir_part, p_services,
        p_printed_handbook, p_role, p_portrait_consent
      ),
      v_registration.id
    ) is null then
      v_registration := public.change_registration(
        v_registration, v_conference.id, p_phone, p_email, p_line_id, p_venue_id, p_course_ids,
        p_lunch_option_id, p_choir_part, p_services, p_printed_handbook,
        p_role, false, true, p_portrait_consent
      );
    end if;
  exception when others then
    -- 互相等待照樣丟出，報名服務會整筆重送。
    if sqlstate = '40P01' then
      raise;
    end if;
    get stacked diagnostics v_detail = pg_exception_detail;
    return jsonb_build_object('error', sqlerrm, 'detail', nullif(v_detail, ''));
  end;

  return to_jsonb(v_registration);
end;
$$;

revoke all on function public.update_registration from public, anon, authenticated;
grant execute on function public.update_registration to service_role;

-- 多收肖像使用授權。其他和 20261106000001_drop_afternoon_activity_functions.sql 的版本相同。
drop function public.staff_update_registration(
  uuid, text, text, text, uuid, uuid[], uuid, text, text[], boolean, text, boolean, uuid
);

CREATE FUNCTION public.staff_update_registration(p_registration_id uuid, p_phone text, p_email text, p_line_id text, p_venue_id uuid, p_course_ids uuid[], p_lunch_option_id uuid, p_choir_part text, p_services text[], p_printed_handbook boolean, p_role text, p_confirm_full boolean, p_submission_key uuid DEFAULT NULL::uuid, p_portrait_consent boolean DEFAULT NULL)
 RETURNS registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_conference public.conferences;
  v_registration public.registrations;
begin
  perform public.reject_read_only();
  if not public.is_staff_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_conference from public.conferences where is_current for key share;

  -- 鎖住這一筆：和報名者自己的修改、取消依序處理。
  select * into v_registration
  from public.registrations
  where id = p_registration_id and conference_id = v_conference.id
  for update;
  if v_registration.id is null then
    raise exception 'registration_not_found';
  end if;
  if v_registration.status <> 'registered' then
    raise exception 'registration_cancelled';
  end if;

  -- 身分類別必填；沒送來（null）時 change_registration 會保留原本的，所以這裡先擋下。
  if p_role is null then
    raise exception 'role_invalid';
  end if;

  -- 用過的送出編號不再修改，回傳這一筆現在的內容。
  if public.claim_submission(
    p_submission_key,
    'staff_update',
    public.change_fingerprint(
      p_phone, p_email, p_line_id, p_venue_id, p_course_ids, p_lunch_option_id,
      p_choir_part, p_services, p_printed_handbook, p_role, p_portrait_consent
    ),
    v_registration.id
  ) is not null then
    return v_registration;
  end if;

  return public.change_registration(
    v_registration, v_conference.id, p_phone, p_email, p_line_id, p_venue_id, p_course_ids,
    p_lunch_option_id, p_choir_part, p_services, p_printed_handbook,
    p_role, coalesce(p_confirm_full, false), false, p_portrait_consent
  );
end;
$function$
;

revoke all on function public.staff_update_registration from public, anon;
grant execute on function public.staff_update_registration to authenticated;

-- 查詢多回傳肖像使用授權，修改時報名表才帶得出她原本的選擇。其他和 20261129000000 的版本相同。
CREATE OR REPLACE FUNCTION public.lookup_registration(p_name text, p_phone text, p_registration_number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := public.lookup_name_key(p_name);
  v_hash text;
  v_found jsonb;
begin
  perform public.reject_read_only();
  if coalesce(v_key, '') = '' or (p_phone is null and p_registration_number is null) then
    return '[]';
  end if;

  v_hash := public.lookup_attempt_start(p_name);

  select coalesce(jsonb_agg(to_jsonb(matched) - 'created_at' order by matched.created_at desc, matched.id), '[]')
  into v_found
  from (
    select
      r.id, r.name, r.phone, r.registration_number, r.email, r.line_id,
      r.stake_id, r.ward_id, r.venue_id,
      array(
        select rc.course_id from public.registration_courses rc where rc.registration_id = r.id
      ) as course_ids,
      r.lunch_option_id, r.choir_part, r.services, r.printed_handbook, r.portrait_consented_at, r.role,
      r.status,
      s.name_zh as stake_name_zh, s.name_en as stake_name_en,
      w.name_zh as ward_name_zh, w.name_en as ward_name_en,
      r.created_at
    from public.registrations r
    join public.conferences c on c.id = r.conference_id and c.is_current
    join public.stakes s on s.id = r.stake_id
    join public.wards w on w.id = r.ward_id
    where (r.phone = p_phone or r.registration_number = p_registration_number)
      and public.lookup_name_key(r.name) = v_key
  ) as matched;

  if v_found = '[]' then
    perform public.lookup_attempt_failed(
      v_hash, (p_phone is not null)::integer + (p_registration_number is not null)::integer
    );
  end if;
  return v_found;
end;
$function$
;
