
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

  -- Get user's account memberships with roles
  SELECT array_agg(account_id), 
         COALESCE(json_agg(json_build_object('account_id', account_id, 'role', role)), '[]'::json)
  INTO _account_ids, _account_roles
  FROM account_members WHERE user_id = _user_id;

  _account_ids := COALESCE(_account_ids, ARRAY[]::uuid[]);

  -- Get accounts (admin sees all, others see own)
  -- Get own domain IDs
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[])
  INTO _own_domain_ids
  FROM domains
  WHERE CASE WHEN _is_admin THEN true ELSE account_id = ANY(_account_ids) END;

  -- Get subscribed domain IDs
  SELECT COALESCE(array_agg(DISTINCT ads.domain_id), ARRAY[]::uuid[])
  INTO _sub_domain_ids
  FROM account_domain_subscriptions ads
  JOIN domains d ON d.id = ads.domain_id AND d.status = 'published'
  WHERE ads.account_id = ANY(_account_ids);

  _all_domain_ids := (SELECT array_agg(DISTINCT x) FROM unnest(_own_domain_ids || _sub_domain_ids) x);
  _all_domain_ids := COALESCE(_all_domain_ids, ARRAY[]::uuid[]);

  -- Get member project IDs (direct invitations)
  SELECT COALESCE(array_agg(project_id), ARRAY[]::uuid[])
  INTO _member_project_ids
  FROM project_members WHERE user_id = _user_id;

  -- Get own project IDs
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[])
  INTO _own_project_ids
  FROM projects WHERE domain_id = ANY(_all_domain_ids);

  _all_project_ids := (SELECT array_agg(DISTINCT x) FROM unnest(_own_project_ids || _member_project_ids) x);
  _all_project_ids := COALESCE(_all_project_ids, ARRAY[]::uuid[]);

  -- Build result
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
        SELECT id, name, domain_id, is_published
        FROM projects WHERE id = ANY(_member_project_ids) AND id != ALL(_own_project_ids)
        ORDER BY name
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
        SELECT id, name, domain_id, artifact_id, ttl_content, concept_cloud, ontology_type, tool_type_id, generated_at, created_at, updated_at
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
