/*
 * 場地的 LINE 群組連結（#134）：每間教堂一個志工群組（勾了「前一天準備」的人）、一個即席唱詩班群組。
 * 確認信只給報名這間教堂、勾了該項的人；連結每年不同，複製新年度時不沿用（copy_conference 只複製列出的欄位）。
 */
alter table public.venues
  add column volunteer_line_url text,
  add column choir_line_url text,
  -- 只接受 LINE 的邀請網址，不能有空白或控制字元。
  add constraint venues_volunteer_line_url_valid check (
    volunteer_line_url ~ '^https://line\.me/[^[:space:][:cntrl:]]+$'
  ),
  add constraint venues_choir_line_url_valid check (
    choir_line_url ~ '^https://line\.me/[^[:space:][:cntrl:]]+$'
  );

-- 群組連結只給報名的人（在確認信裡），前台訪客讀不到。
-- 訪客原本是整張表的讀取授權，要先整張收回，再一欄一欄給。之後幫 venues 加欄位、而且前台要讀的話，
-- 要記得在新 migration 裡 grant select (新欄位) ... to anon。
revoke select on table public.venues from anon;
grant select (
  id, conference_id, position, name_zh, name_en, address_zh, address_en, features_zh, features_en,
  created_at, updated_at, region, site_key
) on table public.venues to anon;

-- 確認信多帶報名時間、年度大會的年度與時間，以及她那間教堂的群組連結。其他和 20261129000000 相同。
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
                  jsonb_build_object('id', co.id, 'title_zh', co.title_zh, 'title_en', co.title_en)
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
