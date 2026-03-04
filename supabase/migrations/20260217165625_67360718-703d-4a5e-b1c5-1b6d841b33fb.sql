
-- Update get_step_configuration to include step_tools and step_artifact_tools
CREATE OR REPLACE FUNCTION public.get_step_configuration(_step_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _user_id uuid := auth.uid();
  _domain_id uuid;
  _account_id uuid;
  _is_admin boolean;
  result json;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  SELECT d.id, d.account_id INTO _domain_id, _account_id
  FROM steps s
  JOIN workflows w ON w.id = s.workflow_id
  JOIN projects p ON p.id = w.project_id
  JOIN domains d ON d.id = p.domain_id
  WHERE s.id = _step_id;

  IF _domain_id IS NULL THEN
    RAISE EXCEPTION 'Step not found';
  END IF;

  IF NOT _is_admin THEN
    IF NOT is_account_member(_user_id, _account_id) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  END IF;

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
      SELECT json_agg(json_build_object('id', t.id, 'name', t.name, 'description', t.description, 'is_enabled', t.is_enabled, 'config', t.config, 'tool_type', t.tool_type) ORDER BY t.name)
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
    ), '[]'::json),
    'step_tool_ids', COALESCE((
      SELECT json_agg(st.domain_tool_id)
      FROM step_tools st WHERE st.step_id = _step_id AND st.is_enabled = true
    ), '[]'::json),
    'step_artifact_tools', COALESCE((
      SELECT json_agg(json_build_object(
        'id', sat.id,
        'artifact_id', sat.artifact_id,
        'domain_tool_id', sat.domain_tool_id,
        'direction', sat.direction
      ))
      FROM step_artifact_tools sat WHERE sat.step_id = _step_id
    ), '[]'::json)
  ) INTO result;

  RETURN result;
END;
$function$;

-- Update save_step_configuration to handle step_tools and step_artifact_tools
CREATE OR REPLACE FUNCTION public.save_step_configuration(
  _step_id uuid,
  _input_artifact_ids uuid[],
  _output_artifact_id uuid,
  _ontology_ids uuid[],
  _tool_names text[],
  _step_tool_ids uuid[] DEFAULT ARRAY[]::uuid[],
  _step_artifact_tools json DEFAULT '[]'::json
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _user_id uuid := auth.uid();
  _account_id uuid;
  _agent_id uuid;
  _is_admin boolean;
  _sat json;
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

  -- 1. Update input artifacts
  DELETE FROM step_input_artifacts WHERE step_id = _step_id;
  IF array_length(_input_artifact_ids, 1) > 0 THEN
    INSERT INTO step_input_artifacts (step_id, artifact_id)
    SELECT _step_id, unnest(_input_artifact_ids);
  END IF;

  -- 2. Update output artifact
  DELETE FROM step_output_artifacts WHERE step_id = _step_id;
  IF _output_artifact_id IS NOT NULL THEN
    INSERT INTO step_output_artifacts (step_id, artifact_id)
    VALUES (_step_id, _output_artifact_id);
  END IF;

  -- 3. Update ontologies
  DELETE FROM step_domain_ontologies WHERE step_id = _step_id;
  IF array_length(_ontology_ids, 1) > 0 THEN
    INSERT INTO step_domain_ontologies (step_id, ontology_id)
    SELECT _step_id, unnest(_ontology_ids);
  END IF;

  -- 4. Update agent tools
  SELECT id INTO _agent_id FROM agents WHERE step_id = _step_id;
  IF _agent_id IS NOT NULL THEN
    UPDATE agents SET tools = _tool_names WHERE id = _agent_id;
  ELSE
    INSERT INTO agents (step_id, tools) VALUES (_step_id, _tool_names);
  END IF;

  -- 5. Update step_tools
  DELETE FROM step_tools WHERE step_id = _step_id;
  IF array_length(_step_tool_ids, 1) > 0 THEN
    INSERT INTO step_tools (step_id, domain_tool_id)
    SELECT _step_id, unnest(_step_tool_ids);
  END IF;

  -- 6. Update step_artifact_tools
  DELETE FROM step_artifact_tools WHERE step_id = _step_id;
  IF _step_artifact_tools IS NOT NULL AND _step_artifact_tools::text != '[]' THEN
    INSERT INTO step_artifact_tools (step_id, artifact_id, domain_tool_id, direction)
    SELECT
      _step_id,
      (elem->>'artifact_id')::uuid,
      (elem->>'domain_tool_id')::uuid,
      elem->>'direction'
    FROM json_array_elements(_step_artifact_tools) AS elem;
  END IF;

  RETURN json_build_object('success', true);
END;
$function$;
