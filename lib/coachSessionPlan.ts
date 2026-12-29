import type { CoachSessionDuration, CoachSessionPlanMode, CoachTrainingExperience } from "./types";

// Aturan ukuran sesi Coach. Dipakai bersama oleh form, generator, dan validasi
// server agar angka yang dilihat pengguna selalu sama dengan hasil generator.

export const COACH_SESSION_DURATIONS: { value: CoachSessionDuration; label: string }[] = [
  { value: 30, label: "30 menit" },
  { value: 45, label: "45 menit" },
  { value: 60, label: "1 jam" },
  { value: 90, label: "1,5 jam" },
  { value: 120, label: "2 jam" },
];

export const MIN_COACH_EXERCISES = 3;
export const MAX_COACH_EXERCISES = 10;
export const DEFAULT_COACH_EXERCISES = 5;
/** Di atas angka ini pemula mendapat saran ringan, tetapi pilihannya tetap diikuti. */
export const BEGINNER_EXERCISE_ADVICE_LIMIT = 7;

const EXERCISES_BY_DURATION: Record<CoachSessionDuration, { beginner: number; regular: number }> = {
  30: { beginner: 4, regular: 4 },
  45: { beginner: 5, regular: 5 },
  60: { beginner: 5, regular: 6 },
  90: { beginner: 6, regular: 8 },
  120: { beginner: 7, regular: 10 },
};

const MINUTES_BY_EXERCISES: Record<number, number> = {
  3: 25, 4: 30, 5: 45, 6: 60, 7: 75, 8: 90, 9: 105, 10: 120,
};

export function isCoachSessionDuration(value: unknown): value is CoachSessionDuration {
  return COACH_SESSION_DURATIONS.some((option) => option.value === value);
}

export function isCoachSessionPlanMode(value: unknown): value is CoachSessionPlanMode {
  return value === "duration" || value === "exercise_count";
}

export function isCoachExerciseCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= MIN_COACH_EXERCISES && (value as number) <= MAX_COACH_EXERCISES;
}

export function clampCoachExerciseCount(value: number): number {
  return Math.max(MIN_COACH_EXERCISES, Math.min(MAX_COACH_EXERCISES, Math.round(value)));
}

export function estimateSessionMinutes(exerciseCount: number): number {
  return MINUTES_BY_EXERCISES[clampCoachExerciseCount(exerciseCount)];
}

export function resolveExerciseCount(input: {
  sessionPlanMode?: CoachSessionPlanMode;
  exercisesPerSession?: number;
  sessionDurationMinutes: CoachSessionDuration;
  trainingExperience: CoachTrainingExperience;
}): number {
  if (input.sessionPlanMode === "exercise_count" && input.exercisesPerSession !== undefined) {
    return clampCoachExerciseCount(input.exercisesPerSession);
  }
  const limit = EXERCISES_BY_DURATION[input.sessionDurationMinutes];
  return input.trainingExperience === "beginner" ? limit.beginner : limit.regular;
}
