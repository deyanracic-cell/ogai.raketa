
-- Fast add step (bypasses RLS)
CREATE OR REPLACE FUNCTION public.add_step_to_stage(
  _workflow_id uuid,
  _stage_id uuid,
  _name text,
  _sort_order integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _account_id uuid;
  _is_admin boolean;
  _new_step_id uuid;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  IF NOT _is_admin THEN
    SELECT d.account_id INTO _account_id
    FROM workflows w
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE w.id = _workflow_id;

    IF _account_id IS NULL THEN
      RAISE EXCEPTION 'Workflow not found';
    END IF;

    IF NOT is_account_member(_user_id, _account_id) THEN
      RAISE EXCEPTION 'Access denied';
    END IF;
  END IF;

  INSERT INTO steps (workflow_id, stage_id, name, position_x, position_y, sort_order)
  VALUES (_workflow_id, _stage_id, _name, 0, 0, _sort_order)
  RETURNING id INTO _new_step_id;

  RETURN _new_step_id;
END;
$$;

-- Fast delete step (bypasses RLS)
CREATE OR REPLACE FUNCTION public.delete_step(_step_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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

  -- Delete related edges
  DELETE FROM edges WHERE source_step_id = _step_id OR target_step_id = _step_id;
  -- Delete related config
  DELETE FROM step_input_artifacts WHERE step_id = _step_id;
  DELETE FROM step_output_artifacts WHERE step_id = _step_id;
  DELETE FROM step_domain_ontologies WHERE step_id = _step_id;
  DELETE FROM step_tools WHERE step_id = _step_id;
  DELETE FROM step_artifact_tools WHERE step_id = _step_id;
  DELETE FROM agents WHERE step_id = _step_id;
  -- Delete step
  DELETE FROM steps WHERE id = _step_id;

  RETURN json_build_object('success', true);
END;
$$;
