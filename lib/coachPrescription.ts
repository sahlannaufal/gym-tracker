import type { ExerciseCatalogItem } from "./exerciseCatalog";
import type { CoachGoalType, CoachTrainingExperience } from "./types";
import { getMovementPattern, isCompoundPattern } from "./coachExercisePool";

export type CoachPrescription = { sets: number; reps: string; restSeconds: number };
export type CoachRepTarget = { min: number; max: number; unit: "reps" | "seconds" };

const HOLD_EXERCISES = /plank|side bridge/i;
const COMPOUND_NAMES = /press|squat|deadlift|row|pull-?up|chin-?up|pulldown|lunge|push-?up|dip|step-up/i;
const NOT_COMPOUND_NAMES = /calf|crunch|curl|raise|fly|extension|kickback|pushdown/i;
const ONE_SIDED = /one arm|one leg|single leg|single arm|split squat|lunge|step-up|side bridge|side plank|alternate/i;

const COMPOUND: Record<CoachGoalType, Omit<CoachPrescription, "sets">> = {
  build_muscle: { reps: "8–12", restSeconds: 90 },
  build_strength: { reps: "6–8", restSeconds: 120 },
  lose_fat: { reps: "10–12", restSeconds: 75 },
  general_fitness: { reps: "10–12", restSeconds: 90 },
};

/**
 * Saran umum untuk pemula. Dihitung dari goal + gerakan sehingga tidak perlu
 * disimpan; gerakan pengganti otomatis mendapat saran yang sesuai.
 */
export function getCoachPrescription(
  item: ExerciseCatalogItem,
  goalType: CoachGoalType,
  experience: CoachTrainingExperience,
): CoachPrescription | null {
  return experience === "beginner" ? getBasePrescription(item, goalType) : null;
}

/** Target repetisi dalam angka untuk Penilaian Coach; berlaku di semua tingkat pengalaman. */
export function getCoachRepTarget(item: ExerciseCatalogItem, goalType: CoachGoalType): CoachRepTarget {
  const { reps } = getBasePrescription(item, goalType);
  const [min, max] = (reps.match(/\d+/g) ?? []).map(Number);
  return { min, max, unit: reps.includes("detik") ? "seconds" : "reps" };
}

function getBasePrescription(item: ExerciseCatalogItem, goalType: CoachGoalType): CoachPrescription {
  const name = item.sourceName;
  const side = ONE_SIDED.test(name) ? " per sisi" : "";
  if (HOLD_EXERCISES.test(name)) return { sets: 3, reps: `20–30 detik${side}`, restSeconds: 45 };
  if (item.category === "waist") return { sets: 3, reps: `10–15${side}`, restSeconds: 45 };
  if (item.category === "lower legs") return { sets: 3, reps: `12–15${side}`, restSeconds: 60 };

  const pattern = getMovementPattern(item);
  const compound = pattern
    ? isCompoundPattern(pattern)
    : COMPOUND_NAMES.test(name) && !NOT_COMPOUND_NAMES.test(name);
  if (!compound) return { sets: 2, reps: `10–15${side}`, restSeconds: 60 };
  const base = COMPOUND[goalType];
  return { sets: 3, reps: `${base.reps}${side}`, restSeconds: base.restSeconds };
}

export function formatCoachPrescription(value: CoachPrescription): string {
  return `${value.sets} set × ${value.reps}`;
}
