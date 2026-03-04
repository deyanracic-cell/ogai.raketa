
CREATE OR REPLACE FUNCTION public.get_workflow_step_artifacts(_workflow_id uuid)
RETURNS json
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _account_id uuid;
  _is_admin boolean;
  _is_member boolean;
  result json;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  IF NOT _is_admin THEN
    -- Check account membership
    SELECT d.account_id INTO _account_id
    FROM workflows w
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE w.id = _workflow_id;

    IF _account_id IS NULL THEN
      -- Check project membership
      SELECT w.project_id INTO _account_id
      FROM workflows w WHERE w.id = _workflow_id;
      
      _is_member := is_project_member(_user_id, _account_id);
      IF NOT _is_member THEN
        RETURN json_build_object('inputs', '[]'::json, 'outputs', '[]'::json);
      END IF;
    ELSE
      IF NOT is_account_member(_user_id, _account_id) THEN
        _is_member := false;
        -- fallback: check project membership
        SELECT w.project_id INTO _account_id
        FROM workflows w WHERE w.id = _workflow_id;
        _is_member := is_project_member(_user_id, _account_id);
        IF NOT _is_member THEN
          RETURN json_build_object('inputs', '[]'::json, 'outputs', '[]'::json);
        END IF;
      END IF;
    END IF;
  END IF;

  SELECT json_build_object(
    'inputs', COALESCE((
      SELECT json_agg(json_build_object(
        'step_id', sia.step_id,
        'artifact_id', a.id,
        'name', a.name,
        'description', a.description,
        'domain_id', a.domain_id
      ))
      FROM step_input_artifacts sia
      JOIN steps s ON s.id = sia.step_id AND s.workflow_id = _workflow_id
      JOIN artifacts a ON a.id = sia.artifact_id
    ), '[]'::json),
    'outputs', COALESCE((
      SELECT json_agg(json_build_object(
        'step_id', soa.step_id,
        'artifact_id', a.id,
        'name', a.name,
        'description', a.description,
        'domain_id', a.domain_id
      ))
      FROM step_output_artifacts soa
      JOIN steps s ON s.id = soa.step_id AND s.workflow_id = _workflow_id
      JOIN artifacts a ON a.id = soa.artifact_id
    ), '[]'::json)
  ) INTO result;

  RETURN result;
END;
$$;
