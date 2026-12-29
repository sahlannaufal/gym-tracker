import type { ExerciseCatalogItem } from "./exerciseCatalog";
import { getCoachRepTarget, type CoachRepTarget } from "./coachPrescription";
import type { CoachGoalType, Workout, WorkoutDifficulty } from "./types";

/**
 * Penilaian latihan berbasis aturan (tanpa AI). Semua fungsi di sini murni:
 * hasilnya hanya bergantung pada catatan latihan, target, dan alat.
 */

export type CoachProgress = "record" | "up" | "same" | "down" | "first";
export type CoachAdviceKind = "increase" | "hold" | "decrease";

export type CoachExerciseEvaluation = {
  name: string;
  progress: CoachProgress;
  today: string;
  previous: string | null;
  advice: CoachAdviceKind;
  message: string;
};

export type CoachSessionEvaluation = {
  headline: string;
  summary: string;
  exercises: CoachExerciseEvaluation[];
  missing: string[];
};

export type CoachEvaluationInput = {
  date: string;
  goalType: CoachGoalType;
  workouts: Workout[];
  /** Gerakan yang dijalankan hari ini; `item` null untuk latihan di luar katalog. */
  exercises: Array<{ name: string; item: ExerciseCatalogItem | null }>;
};

type Performance = {
  /** Beban utama: yang terberat, atau bantuan terkecil pada alat assisted. */
  weight: number;
  sets: number;
  minReps: number;
  maxReps: number;
  averageReps: number;
  totalReps: number;
  difficulty: WorkoutDifficulty | null;
};

const kg = (value: number) =>
  `${value.toLocaleString("id-ID", { maximumFractionDigits: 2 })} kg`;

/** Nilai terbaru yang terisi; set yang ditambah setelahnya belum punya nilai. */
export function getExerciseDifficulty(entries: Workout[]): WorkoutDifficulty | null {
  return [...entries]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .find((entry) => entry.difficulty)?.difficulty ?? null;
}

function getPerformance(entries: Workout[], assisted: boolean): Performance {
  const weights = entries.map((entry) => entry.weight);
  const weight = assisted ? Math.min(...weights) : Math.max(...weights);
  // Set pemanasan (beban lebih ringan) tidak ikut dinilai.
  const working = entries.filter((entry) => entry.weight === weight);
  const sets = working.reduce((sum, entry) => sum + entry.sets, 0);
  const totalReps = working.reduce((sum, entry) => sum + entry.reps * entry.sets, 0);
  const reps = working.map((entry) => entry.reps);
  return {
    weight,
    sets,
    minReps: Math.min(...reps),
    maxReps: Math.max(...reps),
    averageReps: totalReps / sets,
    totalReps,
    difficulty: getExerciseDifficulty(entries),
  };
}

/** Perkiraan 1RM (Epley) agar beban dan repetisi berbeda bisa dibandingkan. */
const strengthScore = (value: Performance) =>
  value.weight * (1 + value.maxReps / 30);

/** Positif bila `current` lebih baik, negatif bila lebih rendah, 0 bila setara. */
function comparePerformance(
  current: Performance,
  previous: Performance,
  target: CoachRepTarget | null,
  assisted: boolean,
): number {
  if (current.weight === previous.weight) {
    if (current.maxReps !== previous.maxReps) {
      const change = current.maxReps - previous.maxReps;
      // Turun sedikit (1 repetisi, atau 10% pada tahanan detik) masih wajar.
      const tolerance = Math.max(1, previous.maxReps * 0.1);
      return change > 0 || change < -tolerance ? change : 0;
    }
    return current.totalReps > previous.totalReps ? 1 : 0;
  }
  const harder = assisted
    ? current.weight < previous.weight
    : current.weight > previous.weight;
  // Beban naik dan repetisi masih dalam target selalu dihitung maju, sekalipun
  // repetisinya turun; itulah yang disarankan Coach.
  if (harder && current.minReps >= (target?.min ?? 1)) return 1;
  if (assisted || current.weight === 0 || previous.weight === 0) return harder ? 0 : -1;
  const ratio = strengthScore(current) / strengthScore(previous);
  if (ratio > 1.005) return 1;
  return ratio < 0.95 ? -1 : 0;
}

/** Lompatan beban terkecil yang lazim tersedia pada tiap alat. */
function getWeightStep(equipment: string, weight: number): number {
  if (equipment === "dumbbell" || equipment === "kettlebell") return weight < 10 ? 1 : 2;
  return 2.5;
}

const round = (value: number) => Math.round(value * 100) / 100;

function getAdvice(
  current: Performance,
  previous: Performance | null,
  target: CoachRepTarget | null,
  item: ExerciseCatalogItem | null,
  assisted: boolean,
): { advice: CoachAdviceKind; message: string } {
  const { difficulty } = current;
  if (!target || !item) {
    return difficulty === "hard"
      ? { advice: "hold", message: "Pertahankan dulu sampai terasa lebih ringan." }
      : { advice: "hold", message: "Coba tambah 1 repetisi di tiap set." };
  }

  const isHold = target.unit === "seconds";
  const unit = isHold ? "detik" : "repetisi";
  const range = `${target.min}–${target.max} ${unit}`;
  const reachedTop = current.minReps >= target.max;
  // Beban band tidak sebanding antar sesi, jadi diperlakukan seperti tanpa beban.
  const noWeight = isHold || current.weight === 0 || /band/.test(item.equipment);

  if (reachedTop) {
    if (difficulty === "hard") {
      return { advice: "hold", message: "Target tercapai tetapi masih berat. Ulangi sekali lagi sampai terasa pas." };
    }
    if (!difficulty) {
      return { advice: "hold", message: "Target tercapai. Isi tingkat kesulitannya untuk mendapat saran berikutnya." };
    }
    if (current.sets < 2) {
      return { advice: "hold", message: `Target tercapai di 1 set. Lakukan minimal 2 set di ${range} sebelum naik.` };
    }
    if (noWeight) {
      return { advice: "increase", message: "Saatnya lebih menantang: tambah 1 set, perlambat gerakan, atau pilih variasi yang lebih sulit." };
    }
    const step = getWeightStep(item.equipment, current.weight);
    // Naik maksimal 5%, tetapi tidak kurang dari satu lompatan alat.
    const change = Math.max(1, Math.floor((current.weight * 0.05) / step)) * step;
    if (assisted) {
      const next = Math.max(0, round(current.weight - change));
      return { advice: "increase", message: `Kurangi bantuan ke sekitar ${kg(next)}, mulai lagi dari ${target.min} repetisi.` };
    }
    return { advice: "increase", message: `Naik ke sekitar ${kg(round(current.weight + change))}, mulai lagi dari ${target.min} repetisi.` };
  }

  const belowTarget = (value: Performance) =>
    value.averageReps < target.min && value.difficulty === "hard";
  if (belowTarget(current)) {
    if (!previous || !belowTarget(previous)) {
      return { advice: "hold", message: `Pertahankan dulu. Kalau sesi berikutnya masih berat dan di bawah ${target.min} ${unit}, turunkan.` };
    }
    const step = getWeightStep(item.equipment, current.weight);
    const change = Math.max(1, Math.round((current.weight * 0.075) / step)) * step;
    if (assisted) {
      return { advice: "decrease", message: `Dua sesi terasa berat. Tambah bantuan ke sekitar ${kg(round(current.weight + change))}, kejar ${range}.` };
    }
    const next = round(current.weight - change);
    if (noWeight || next <= 0) {
      return { advice: "decrease", message: `Dua sesi terasa berat. Pilih variasi yang lebih mudah dan kejar ${range}.` };
    }
    return { advice: "decrease", message: `Dua sesi terasa berat. Turun ke sekitar ${kg(next)} dan kejar ${range}.` };
  }

  if (difficulty === "hard") {
    return { advice: "hold", message: `Pertahankan dulu, targetnya ${range} di semua set.` };
  }
  return {
    advice: "hold",
    message: isHold
      ? `Tahan sekitar 5 detik lebih lama, targetnya ${range}.`
      : `${noWeight ? "Tambah" : "Beban tetap, tambah"} 1 repetisi di tiap set sampai semua set ${target.max}.`,
  };
}

function describe(value: Performance, target: CoachRepTarget | null, assisted: boolean): string {
  const reps = value.minReps === value.maxReps ? `${value.maxReps}` : `${value.minReps}–${value.maxReps}`;
  const unit = target?.unit === "seconds" ? " detik" : "";
  const load = value.weight === 0
    ? ""
    : `${assisted ? "bantuan " : ""}${kg(value.weight)} · `;
  return `${load}${value.sets} set × ${reps}${unit}`;
}

function evaluateExercise(
  name: string,
  item: ExerciseCatalogItem | null,
  input: CoachEvaluationInput,
): CoachExerciseEvaluation | null {
  const byDate = new Map<string, Workout[]>();
  for (const workout of input.workouts) {
    if (workout.exercise !== name || workout.date > input.date) continue;
    byDate.set(workout.date, [...(byDate.get(workout.date) ?? []), workout]);
  }
  const todayEntries = byDate.get(input.date);
  if (!todayEntries) return null;
  byDate.delete(input.date);

  // Pada alat assisted, angka kg adalah bantuan: makin kecil makin berat.
  const assisted = Boolean(item && /assisted/i.test(item.sourceName) && item.equipment !== "body weight");
  const target = item ? getCoachRepTarget(item, input.goalType) : null;
  const current = getPerformance(todayEntries, assisted);
  const history = [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([, entries]) => getPerformance(entries, assisted));
  const previous = history[0] ?? null;

  let progress: CoachProgress = "first";
  if (previous) {
    const change = comparePerformance(current, previous, target, assisted);
    progress = change > 0 ? "up" : change < 0 ? "down" : "same";
    // Rekor baru butuh minimal dua sesi pembanding agar berarti.
    if (
      progress === "up" && history.length >= 2 &&
      history.every((past) => comparePerformance(current, past, target, assisted) > 0)
    ) progress = "record";
  }

  return {
    name,
    progress,
    today: describe(current, target, assisted),
    previous: previous ? describe(previous, target, assisted) : null,
    ...getAdvice(current, previous, target, item, assisted),
  };
}

export function evaluateCoachSession(input: CoachEvaluationInput): CoachSessionEvaluation | null {
  const unique = [...new Map(input.exercises.map((exercise) => [exercise.name, exercise])).values()];
  const exercises: CoachExerciseEvaluation[] = [];
  const missing: string[] = [];
  for (const { name, item } of unique) {
    const result = evaluateExercise(name, item, input);
    if (result) exercises.push(result);
    else missing.push(name);
  }
  if (exercises.length === 0) return null;

  const count = (...kinds: CoachProgress[]) =>
    exercises.filter((exercise) => kinds.includes(exercise.progress)).length;
  const up = count("up", "record");
  const down = count("down");
  const compared = exercises.length - count("first");

  let headline = "Performa kamu stabil";
  let summary = "Hasilnya setara dengan sesi sebelumnya. Ikuti saran di bawah untuk naik pelan-pelan.";
  if (compared === 0) {
    headline = "Catatan awal tersimpan";
    summary = "Mulai sesi berikutnya, Coach bisa membandingkan progresmu.";
  } else if (up > down) {
    headline = "Progres kamu naik";
    summary = `${up} dari ${compared} gerakan lebih baik dari sesi sebelumnya.`;
  } else if (down > up) {
    headline = "Performa sedikit turun";
    summary = `${down} dari ${compared} gerakan di bawah sesi sebelumnya. Ini wajar sesekali, misalnya saat kurang tidur.`;
  }
  return { headline, summary, exercises, missing };
}
