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
