-- Migration to add actual_return_date to leave_requests
ALTER TABLE public.leave_requests ADD COLUMN actual_return_date DATE;
