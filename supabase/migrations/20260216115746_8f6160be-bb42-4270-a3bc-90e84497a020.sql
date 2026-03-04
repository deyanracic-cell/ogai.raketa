
CREATE OR REPLACE FUNCTION public.get_step_configuration(_step_id uuid)
RETURNS json
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _domain_id uuid;
  _account_id uuid;
  _is_admin boolean;
  result json;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  -- Resolve domain_id and account_id in one query
  SELECT d.id, d.account_id INTO _domain_id, _account_id
  FROM steps s
  JOIN workflows w ON w.id = s.workflow_id
  JOIN projects p ON p.id = w.project_id
  JOIN domains d ON d.id = p.domain_id
  WHERE s.id = _step_id;

  IF _domain_id IS NULL THEN
    RAISE EXCEPTION 'Step not found';
  END IF;

  -- Check access
  IF NOT _is_admin THEN
    IF NOT is_account_member(_user_id, _account_id) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  END IF;

  -- Build full result in one query
  SELECT json_build_object(
    'domain_id', _domain_id,
    'domain_artifacts', COALESCE((
      SELECT json_agg(json_build_object('id', a.id, 'name', a.name) ORDER BY a.name)
      FROM artifacts a WHERE a.domain_id = _domain_id
    ), '[]'::json),
    'domain_ontologies', COALESCE((
      SELECT json_agg(json_build_object('id', o.id, 'name', o.name, 'ontology_type', o.ontology_type) ORDER BY o.name)
      FROM ontologies o WHERE o.domain_id = _domain_id AND o.ontology_type = 'domain'
    ), '[]'::json),
    'domain_tools', COALESCE((
      SELECT json_agg(json_build_object('id', t.id, 'name', t.name, 'description', t.description, 'is_enabled', t.is_enabled) ORDER BY t.name)
      FROM domain_tools t WHERE t.domain_id = _domain_id AND t.is_enabled = true
    ), '[]'::json),
    'agent', (
      SELECT json_build_object('id', ag.id, 'system_prompt', ag.system_prompt, 'tools', ag.tools, 'prompt_id', ag.prompt_id)
      FROM agents ag WHERE ag.step_id = _step_id
    ),
    'input_artifact_ids', COALESCE((
      SELECT json_agg(sia.artifact_id)
      FROM step_input_artifacts sia WHERE sia.step_id = _step_id
    ), '[]'::json),
    'output_artifact_ids', COALESCE((
      SELECT json_agg(soa.artifact_id)
      FROM step_output_artifacts soa WHERE soa.step_id = _step_id
    ), '[]'::json),
    'ontology_ids', COALESCE((
      SELECT json_agg(sdo.ontology_id)
      FROM step_domain_ontologies sdo WHERE sdo.step_id = _step_id
    ), '[]'::json)
  ) INTO result;

  RETURN result;
END;
$$;
