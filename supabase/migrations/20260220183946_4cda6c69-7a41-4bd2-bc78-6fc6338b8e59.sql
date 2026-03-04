
-- 1. RPC: get_workflow_editor_data — consolidates 4 queries into 1
CREATE OR REPLACE FUNCTION public.get_workflow_editor_data(_workflow_id uuid)
RETURNS json
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _account_id uuid;
  _project_id uuid;
  _is_admin boolean;
  _is_member boolean;
  result json;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  IF NOT _is_admin THEN
    SELECT d.account_id, w.project_id INTO _account_id, _project_id
    FROM workflows w
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE w.id = _workflow_id;

    IF _account_id IS NULL THEN
      RAISE EXCEPTION 'Workflow not found';
    END IF;

    IF NOT is_account_member(_user_id, _account_id) THEN
      _is_member := is_project_member(_user_id, _project_id);
      IF NOT _is_member THEN
        RAISE EXCEPTION 'Access denied';
      END IF;
    END IF;
  END IF;

  SELECT json_build_object(
    'workflow', (
      SELECT row_to_json(w) FROM (
        SELECT id, name, project_id FROM workflows WHERE id = _workflow_id
      ) w
    ),
    'stages', COALESCE((
      SELECT json_agg(row_to_json(s) ORDER BY s.sort_order)
      FROM (
        SELECT id, name, color, sort_order
        FROM stages WHERE workflow_id = _workflow_id
        ORDER BY sort_order
      ) s
    ), '[]'::json),
    'steps', COALESCE((
      SELECT json_agg(row_to_json(s))
      FROM (
        SELECT id, name, stage_id, position_x, position_y, sort_order, is_valid
        FROM steps WHERE workflow_id = _workflow_id
      ) s
    ), '[]'::json),
    'edges', COALESCE((
      SELECT json_agg(row_to_json(e))
      FROM (
        SELECT id, source_step_id, target_step_id
        FROM edges WHERE workflow_id = _workflow_id
      ) e
    ), '[]'::json)
  ) INTO result;

  RETURN result;
END;
$$;

-- 2. RPC: reorder_steps — batch update sort_order and stage_id
CREATE OR REPLACE FUNCTION public.reorder_steps(_updates json)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _is_admin boolean;
  _account_id uuid;
  _first_step_id uuid;
  _elem json;
BEGIN
  _is_admin := has_role(_user_id, 'admin');

  -- Get first step to check access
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

  -- Batch update
  FOR _elem IN SELECT * FROM json_array_elements(_updates)
  LOOP
    UPDATE steps
    SET stage_id = (_elem->>'stage_id')::uuid,
        sort_order = (_elem->>'sort_order')::integer
    WHERE id = (_elem->>'id')::uuid;
  END LOOP;

  RETURN json_build_object('success', true);
END;
$$;
