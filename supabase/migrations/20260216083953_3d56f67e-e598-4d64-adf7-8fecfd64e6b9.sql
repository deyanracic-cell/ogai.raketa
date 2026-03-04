
-- Create a function to save step configuration atomically, bypassing per-row RLS checks
CREATE OR REPLACE FUNCTION public.save_step_configuration(
  _step_id uuid,
  _input_artifact_ids uuid[],
  _output_artifact_id uuid,
  _ontology_ids uuid[],
  _tool_names text[]
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _account_id uuid;
  _agent_id uuid;
  _is_admin boolean;
BEGIN
  -- Check if user is a global admin
  _is_admin := has_role(_user_id, 'admin');

  IF NOT _is_admin THEN
    -- Check if user is an account member for this step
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

  RETURN json_build_object('success', true);
END;
$$;
