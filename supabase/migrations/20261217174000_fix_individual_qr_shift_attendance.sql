CREATE OR REPLACE FUNCTION public.record_attendance(p_employee_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_company_id uuid;
    v_shift_type text;

    v_deadline time;
    v_timezone text;
    v_night_start time;
    v_night_end time;

    v_arrival_time timestamptz;
    v_local_time timestamp;
    v_attendance_date date;
    v_shift_start timestamptz;

    v_status text;
BEGIN
    SELECT
        e.company_id,
        e.shift_type,
        c.arrival_deadline,
        c.timezone,
        COALESCE(e.night_shift_start_time, c.night_shift_start_time),
        COALESCE(e.night_shift_end_time, c.night_shift_end_time)
    INTO
        v_company_id,
        v_shift_type,
        v_deadline,
        v_timezone,
        v_night_start,
        v_night_end
    FROM public.employees e
    JOIN public.companies c
        ON c.id = e.company_id
    WHERE e.id = p_employee_id
      AND e.is_active = true;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'message', 'Active employee not found'
        );
    END IF;

    IF v_shift_type IS NULL OR v_shift_type NOT IN ('day', 'night') THEN
        RETURN json_build_object(
            'success', false,
            'message', 'Employee shift settings are invalid. Please contact your manager.'
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_timezone_names
        WHERE name = v_timezone
    ) THEN
        RETURN json_build_object(
            'success', false,
            'message', 'Company timezone is invalid. Please contact your manager.'
        );
    END IF;

    v_arrival_time := clock_timestamp();
    v_local_time := v_arrival_time AT TIME ZONE v_timezone;
    v_attendance_date := v_local_time::date;

    IF v_shift_type = 'night' THEN

        IF v_night_start IS NULL
           OR v_night_end IS NULL
           OR v_night_start = v_night_end THEN
            RETURN json_build_object(
                'success', false,
                'message', 'Night Shift schedule is invalid. Please contact your manager.'
            );
        END IF;

        -- After-midnight check-ins belong to the previous shift-start date.
        IF v_night_start > v_night_end
           AND v_local_time::time < v_night_end THEN
            v_attendance_date := v_attendance_date - 1;
        END IF;

        v_shift_start :=
            (v_attendance_date + v_night_start)
            AT TIME ZONE v_timezone;

        IF v_arrival_time > v_shift_start THEN
            v_status := 'Late';
        ELSE
            v_status := 'Present';
        END IF;

    ELSE

        IF v_deadline IS NULL THEN
            RETURN json_build_object(
                'success', false,
                'message', 'Company arrival deadline is not configured.'
            );
        END IF;

        IF v_local_time::time > v_deadline THEN
            v_status := 'Late';
        ELSE
            v_status := 'Present';
        END IF;

    END IF;

    INSERT INTO public.attendance (
        company_id,
        employee_id,
        attendance_date,
        arrival_time,
        status,
        shift_type
    )
    VALUES (
        v_company_id,
        p_employee_id,
        v_attendance_date,
        v_arrival_time,
        v_status,
        v_shift_type
    )
    ON CONFLICT (employee_id, attendance_date) DO NOTHING;

    IF FOUND THEN
        RETURN json_build_object(
            'success', true,
            'message',
            CASE
                WHEN v_status = 'Late'
                THEN 'Attendance recorded successfully. You are marked Late.'
                ELSE 'Attendance recorded successfully!'
            END,
            'shift', v_shift_type
        );
    ELSE
        RETURN json_build_object(
            'success', false,
            'message', 'You have already checked in for this shift.'
        );
    END IF;
END;
$function$;
