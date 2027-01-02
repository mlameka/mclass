-- Remove the duplicate course-group index; idx_lecturelog_group remains.
drop index if exists public.idx_lecturelog_grp;
