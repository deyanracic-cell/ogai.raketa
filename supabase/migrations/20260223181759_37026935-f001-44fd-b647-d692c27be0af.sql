
-- ============================================================
-- P3: Убрать ttl_content из get_workspace_data (уменьшить payload)
-- P4: Batch UPDATE в reorder_steps (убрать FOR LOOP)
-- P5: Оптимизировать handle_new_user (убрать FOR LOOP)
-- P6: Рефакторинг delete_step через CTE
-- ============================================================

-- P3: get_workspace_data без ttl_content
CREATE OR REPLACE FUNCTION public.get_workspace_data(_user_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _is_admin boolean;
  _account_ids uuid[];
  _account_roles json;
  _own_domain_ids uuid[];
  _sub_domain_ids uuid[];
  _all_domain_ids uuid[];
  _member_project_ids uuid[];
  _own_project_ids uuid[];
  _all_project_ids uuid[];
  result json;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  SELECT array_agg(account_id), 
         COALESCE(json_agg(json_build_object('account_id', account_id, 'role', role)), '[]'::json)
  INTO _account_ids, _account_roles
  FROM account_members WHERE user_id = _user_id;

  _account_ids := COALESCE(_account_ids, ARRAY[]::uuid[]);

  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[])
  INTO _own_domain_ids
  FROM domains
  WHERE CASE WHEN _is_admin THEN true ELSE account_id = ANY(_account_ids) END;

  SELECT COALESCE(array_agg(DISTINCT ads.domain_id), ARRAY[]::uuid[])
  INTO _sub_domain_ids
  FROM account_domain_subscriptions ads
  JOIN domains d ON d.id = ads.domain_id AND d.status = 'published'
  WHERE ads.account_id = ANY(_account_ids);

  _all_domain_ids := (SELECT array_agg(DISTINCT x) FROM unnest(_own_domain_ids || _sub_domain_ids) x);
  _all_domain_ids := COALESCE(_all_domain_ids, ARRAY[]::uuid[]);

  SELECT COALESCE(array_agg(project_id), ARRAY[]::uuid[])
  INTO _member_project_ids
  FROM project_members WHERE user_id = _user_id;

  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[])
  INTO _own_project_ids
  FROM projects WHERE domain_id = ANY(_all_domain_ids);

  _all_project_ids := (SELECT array_agg(DISTINCT x) FROM unnest(_own_project_ids || _member_project_ids) x);
  _all_project_ids := COALESCE(_all_project_ids, ARRAY[]::uuid[]);

  SELECT json_build_object(
    'is_admin', _is_admin,
    'account_roles', _account_roles,
    'accounts', COALESCE((
      SELECT json_agg(row_to_json(a) ORDER BY a.name)
      FROM (
        SELECT id, name, owner_id, is_partner, partner_status, created_at, updated_at
        FROM accounts
        WHERE CASE WHEN _is_admin THEN true ELSE id = ANY(_account_ids) END
        ORDER BY name
      ) a
    ), '[]'::json),
    'domains', COALESCE((
      SELECT json_agg(row_to_json(d) ORDER BY d.name)
      FROM (
        SELECT id, name, account_id, status, description
        FROM domains WHERE id = ANY(_own_domain_ids)
        ORDER BY name
      ) d
    ), '[]'::json),
    'subscribed_domains', COALESCE((
      SELECT json_agg(row_to_json(d) ORDER BY d.name)
      FROM (
        SELECT id, name, account_id, status, description
        FROM domains WHERE id = ANY(_sub_domain_ids) AND id != ALL(_own_domain_ids)
        ORDER BY name
      ) d
    ), '[]'::json),
    'projects', COALESCE((
      SELECT json_agg(row_to_json(p) ORDER BY p.name)
      FROM (
        SELECT id, name, domain_id, is_published
        FROM projects WHERE domain_id = ANY(_all_domain_ids)
        ORDER BY name
      ) p
    ), '[]'::json),
    'member_projects', COALESCE((
      SELECT json_agg(row_to_json(p) ORDER BY p.name)
      FROM (
        SELECT pr.id, pr.name, pr.domain_id, pr.is_published, acc.name as account_name, acc.id as account_id
        FROM projects pr
        JOIN domains d ON d.id = pr.domain_id
        JOIN accounts acc ON acc.id = d.account_id
        WHERE pr.id = ANY(_member_project_ids) AND pr.id != ALL(_own_project_ids)
        ORDER BY pr.name
      ) p
    ), '[]'::json),
    'workflows', COALESCE((
      SELECT json_agg(row_to_json(w) ORDER BY w.name)
      FROM (
        SELECT id, name, project_id
        FROM workflows WHERE project_id = ANY(_all_project_ids)
        ORDER BY name
      ) w
    ), '[]'::json),
    'artifacts', COALESCE((
      SELECT json_agg(row_to_json(a) ORDER BY a.name)
      FROM (
        SELECT id, name, description, domain_id
        FROM artifacts WHERE domain_id = ANY(_all_domain_ids)
        ORDER BY name
      ) a
    ), '[]'::json),
    'ontologies', COALESCE((
      SELECT json_agg(row_to_json(o) ORDER BY o.name)
      FROM (
        SELECT id, name, domain_id, artifact_id, concept_cloud, ontology_type, tool_type_id, generated_at, created_at, updated_at
        FROM ontologies WHERE domain_id = ANY(_all_domain_ids)
        ORDER BY name
      ) o
    ), '[]'::json),
    'domain_tools', COALESCE((
      SELECT json_agg(row_to_json(t) ORDER BY t.name)
      FROM (
        SELECT id, name, description, domain_id, tool_type, is_enabled
        FROM domain_tools WHERE domain_id = ANY(_all_domain_ids)
        ORDER BY name
      ) t
    ), '[]'::json)
  ) INTO result;

  RETURN result;
END;
$function$;

-- P4: reorder_steps с batch UPDATE вместо FOR LOOP
CREATE OR REPLACE FUNCTION public.reorder_steps(_updates json)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _user_id uuid := auth.uid();
  _is_admin boolean;
  _account_id uuid;
  _first_step_id uuid;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  _first_step_id := (_updates->0->>'id')::uuid;

  IF _first_step_id IS NULL THEN
    RETURN json_build_object('success', true);
  END IF;

  IF NOT _is_admin THEN
    SELECT d.account_id INTO _account_id
    FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = _first_step_id;

    IF _account_id IS NULL THEN
      RAISE EXCEPTION 'Step not found';
    END IF;

    IF NOT is_account_member(_user_id, _account_id) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  END IF;

  -- Batch update using a single UPDATE with FROM
  UPDATE steps s
  SET stage_id = (u.val->>'stage_id')::uuid,
      sort_order = (u.val->>'sort_order')::integer
  FROM json_array_elements(_updates) AS u(val)
  WHERE s.id = (u.val->>'id')::uuid;

  RETURN json_build_object('success', true);
END;
$function$;

-- P5: handle_new_user без FOR LOOP
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  new_account_id uuid;
BEGIN
  -- Create profile
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'display_name');

  -- Create personal account
  INSERT INTO public.accounts (name, owner_id)
  VALUES (
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NEW.id
  )
  RETURNING id INTO new_account_id;

  -- Add user as admin of the account
  INSERT INTO public.account_members (account_id, user_id, role)
  VALUES (new_account_id, NEW.id, 'admin');

  -- Create token balance with 0 tokens
  INSERT INTO public.user_balances (user_id, token_balance)
  VALUES (NEW.id, 0);

  -- Activate pending invites for this email (set-based, no loop)
  INSERT INTO public.project_members (project_id, user_id, role)
  SELECT pi.project_id, NEW.id, pi.role
  FROM public.pending_invites pi
  WHERE lower(pi.email) = lower(NEW.email::text)
  ON CONFLICT DO NOTHING;

  DELETE FROM public.pending_invites
  WHERE lower(email) = lower(NEW.email::text);

  RETURN NEW;
END;
$function$;

-- P6: delete_step через CTE
CREATE OR REPLACE FUNCTION public.delete_step(_step_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _user_id uuid := auth.uid();
  _account_id uuid;
  _is_admin boolean;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  IF NOT _is_admin THEN
    SELECT d.account_id INTO _account_id
    FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = _step_id;

    IF _account_id IS NULL THEN
      RAISE EXCEPTION 'Step not found';
    END IF;

    IF NOT is_account_member(_user_id, _account_id) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  END IF;

  -- Delete all related data and the step itself in one CTE chain
  WITH del_edges AS (
    DELETE FROM edges WHERE source_step_id = _step_id OR target_step_id = _step_id
  ),
  del_input AS (
    DELETE FROM step_input_artifacts WHERE step_id = _step_id
  ),
  del_output AS (
    DELETE FROM step_output_artifacts WHERE step_id = _step_id
  ),
  del_ontologies AS (
    DELETE FROM step_domain_ontologies WHERE step_id = _step_id
  ),
  del_tools AS (
    DELETE FROM step_tools WHERE step_id = _step_id
  ),
  del_artifact_tools AS (
    DELETE FROM step_artifact_tools WHERE step_id = _step_id
  ),
  del_agents AS (
    DELETE FROM agents WHERE step_id = _step_id
  )
  DELETE FROM steps WHERE id = _step_id;

  RETURN json_build_object('success', true);
END;
$function$;
