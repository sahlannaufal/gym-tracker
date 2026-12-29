-- Tingkat kesulitan opsional per catatan latihan, dipakai kartu Penilaian Coach.
-- Jalankan SEBELUM men-deploy versi aplikasi yang mengirim kolom ini.
alter table public.workouts
  add column if not exists difficulty text;

alter table public.workouts
  drop constraint if exists workouts_difficulty_check;
alter table public.workouts
  add constraint workouts_difficulty_check
  check (difficulty is null or difficulty in ('easy', 'right', 'hard'));

notify pgrst, 'reload schema';
