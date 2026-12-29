import type { ExerciseCatalogItem } from "./exerciseCatalog";
import type {
  CoachEquipmentAccess,
  CoachEquipmentId,
  CoachGoalType,
  CoachMuscleFocus,
  CoachSessionDuration,
  CoachSessionPlanMode,
  CoachTrainingExperience,
} from "./types";
import { decideWeeklySessions } from "./fuzzyCoachDecision";
import { resolveExerciseCount } from "./coachSessionPlan";
import {
  getMovementPattern,
  getPoolItems,
  isCompoundPattern,
  type MovementPattern,
} from "./coachExercisePool";

export type CoachProgramRecommendationInput = {
  goalType: CoachGoalType;
  focus: CoachMuscleFocus;
  focuses: CoachMuscleFocus[];
  equipmentAccess: CoachEquipmentAccess;
  sessionDurationMinutes: CoachSessionDuration;
  sessionPlanMode?: CoachSessionPlanMode;
  exercisesPerSession?: number;
  weeklySessionTarget: number;
  trainingExperience: CoachTrainingExperience;
  equipmentIds?: CoachEquipmentId[];
  variation?: number;
  catalog: ExerciseCatalogItem[];
};

export type CoachProgramDraft = {
  name: string;
  /** Nama katalog dipakai oleh pencatat latihan/tutorial yang sudah ada. */
  exercises: string[];
  /** ID katalog menjadi identitas stabil gerakan Coach. */
  exerciseIds: string[];
};

export type CoachProgramRecommendation = {
  /** Deterministic exercise selection variant so apply can revalidate the preview. */
  variant?: number;
  splitName: string;
  /** Jumlah gerakan yang diminta; program bisa lebih pendek jika alat terbatas. */
  exercisesPerSession: number;
  programs: CoachProgramDraft[];
  summary: string;
  restDays: number;
  reasons: string[];
  fuzzyConfidence: number;
};

type SessionKey = "fullA" | "fullB" | "fullC" | "pushA" | "pushB" | "pullA" | "pullB" | "legsA" | "legsB" | "upperA" | "upperB" | "lowerA" | "lowerB";

const focusLabels: Record<CoachMuscleFocus, string> = {
  full_body: "Full Body", chest: "Dada", back: "Punggung", shoulders: "Bahu", arms: "Lengan", core: "Core", legs: "Kaki",
};
const goalLabels: Record<CoachGoalType, string> = {
  build_muscle: "Membangun massa otot",
  lose_fat: "Menurunkan lemak tubuh",
  build_strength: "Meningkatkan kekuatan",
  general_fitness: "Meningkatkan kebugaran umum",
};
const MUSCLE_FOCUS_COUNT = Object.keys(focusLabels).length - 1;
const focusSessions: Record<CoachMuscleFocus, SessionKey[]> = {
  full_body: [], chest: ["pushA", "pushB", "upperA", "upperB"],
  back: ["pullA", "pullB", "upperA", "upperB"],
  shoulders: ["pushA", "pushB", "upperA", "upperB"],
  arms: ["pushA", "pullA", "upperA", "upperB"],
  core: ["fullA", "fullB", "upperA", "upperB"],
  legs: ["legsA", "legsB", "lowerA", "lowerB"],
};
const sessionNames: Record<SessionKey, string> = {
  fullA: "Full Body A", fullB: "Full Body B", fullC: "Full Body C",
  pushA: "Push A", pushB: "Push B", pullA: "Pull A", pullB: "Pull B",
  legsA: "Legs A", legsB: "Legs B", upperA: "Upper A", upperB: "Upper B",
  lowerA: "Lower A", lowerB: "Lower B",
};

function chooseSplit(input: CoachProgramRecommendationInput, count: number): { name: string; keys: SessionKey[] } {
  const activeFocus = input.focuses[0] ?? input.focus;
  const allMusclesSelected = input.focuses.length === MUSCLE_FOCUS_COUNT;
  const focused = !allMusclesSelected && (input.focuses.length > 0 || activeFocus !== "full_body");
  // Dengan satu sesi per minggu seluruh tubuh tetap harus terlatih; otot fokus
  // mendapat porsi tambahan lewat slot, bukan dengan menghapus otot lain.
  if (count === 1) return { name: "Full Body", keys: ["fullA"] };
  if (count === 2) return focused
    ? { name: `Fokus ${focusLabels[activeFocus]} + Full Body`, keys: [focusSessions[activeFocus][0], "fullB"] }
    : { name: "Upper / Lower", keys: ["upperA", "lowerA"] };
  if (count === 3) return focused
    ? { name: `Fokus ${focusLabels[activeFocus]} + Full Body`, keys: [focusSessions[activeFocus][0], "lowerA", "fullB"] }
    : input.trainingExperience === "beginner"
      ? { name: "Full Body A/B/C", keys: ["fullA", "fullB", "fullC"] }
      : { name: "Push / Pull / Legs", keys: ["pushA", "pullA", "legsA"] };
  if (count === 4) return { name: "Upper / Lower A/B", keys: ["upperA", "lowerA", "upperB", "lowerB"] };
  // Fokus kaki: tiga sesi kaki diselingi upper agar tidak berturut-turut.
  if (count === 5 && focused && activeFocus === "legs") {
    return { name: "Upper / Lower + Fokus", keys: ["lowerA", "upperA", "legsB", "upperB", "lowerB"] };
  }
  if (count === 5) return { name: "Upper / Lower + Fokus", keys: focused
    ? ["upperA", "lowerA", focusSessions[activeFocus][0], "lowerB", focusSessions[activeFocus][1]]
    : ["upperA", "lowerA", "pushA", "pullA", "legsA"] };
  return { name: "Push / Pull / Legs A/B", keys: ["pushA", "pullA", "legsA", "pushB", "pullB", "legsB"] };
}

// Sepuluh slot per sesi, diurutkan menurut prioritas: sesi pendek mengambil slot
// teratas, sesi panjang mengambil lebih banyak tanpa kehilangan keseimbangan.
const sessionSlots: Record<SessionKey, MovementPattern[]> = {
  fullA: ["squat", "horizontalPush", "horizontalPull", "coreStability", "verticalPush", "hinge", "biceps", "triceps", "calf", "lateralRaise"],
  fullB: ["hinge", "verticalPush", "verticalPull", "coreFlexion", "lunge", "horizontalPush", "triceps", "biceps", "rearDelt", "calf"],
  fullC: ["lunge", "inclinePush", "horizontalPull", "coreRotation", "hamstringCurl", "rearDelt", "biceps", "triceps", "glute", "calf"],
  pushA: ["horizontalPush", "verticalPush", "triceps", "inclinePush", "lateralRaise", "chestIsolation", "triceps", "coreStability", "lateralRaise", "horizontalPush"],
  pushB: ["inclinePush", "verticalPush", "triceps", "horizontalPush", "lateralRaise", "chestIsolation", "triceps", "coreFlexion", "lateralRaise", "chestIsolation"],
  pullA: ["verticalPull", "horizontalPull", "biceps", "rearDelt", "horizontalPull", "biceps", "latIsolation", "coreFlexion", "shrug", "verticalPull"],
  pullB: ["horizontalPull", "verticalPull", "biceps", "rearDelt", "verticalPull", "biceps", "latIsolation", "coreRotation", "shrug", "horizontalPull"],
  legsA: ["squat", "hinge", "calf", "lunge", "hamstringCurl", "quadIsolation", "coreFlexion", "glute", "calf", "coreStability"],
  legsB: ["hinge", "lunge", "calf", "squat", "quadIsolation", "hamstringCurl", "coreStability", "glute", "calf", "coreRotation"],
  upperA: ["horizontalPush", "horizontalPull", "verticalPush", "verticalPull", "biceps", "triceps", "lateralRaise", "coreStability", "chestIsolation", "rearDelt"],
  upperB: ["verticalPull", "inclinePush", "horizontalPull", "verticalPush", "triceps", "biceps", "rearDelt", "coreFlexion", "lateralRaise", "chestIsolation"],
  lowerA: ["squat", "hinge", "calf", "coreFlexion", "lunge", "hamstringCurl", "quadIsolation", "glute", "calf", "coreStability"],
  lowerB: ["hinge", "lunge", "calf", "coreStability", "squat", "quadIsolation", "hamstringCurl", "glute", "calf", "coreRotation"],
};

const focusPatterns: Record<CoachMuscleFocus, MovementPattern[]> = {
  full_body: [],
  chest: ["inclinePush", "chestIsolation", "horizontalPush"],
  back: ["horizontalPull", "verticalPull", "latIsolation"],
  shoulders: ["lateralRaise", "rearDelt", "verticalPush"],
  arms: ["biceps", "triceps"],
  core: ["coreFlexion", "coreStability", "coreRotation"],
  legs: ["lunge", "hamstringCurl", "quadIsolation", "glute"],
};

// Pengganti terdekat ketika alat pengguna tidak menyediakan pola utama.
const patternFallbacks: Record<MovementPattern, MovementPattern[]> = {
  horizontalPush: ["inclinePush", "chestIsolation"], inclinePush: ["horizontalPush", "chestIsolation"],
  chestIsolation: ["inclinePush", "horizontalPush"], verticalPush: ["lateralRaise", "inclinePush", "horizontalPush"],
  lateralRaise: ["verticalPush", "rearDelt"], rearDelt: ["horizontalPull", "lateralRaise"],
  verticalPull: ["horizontalPull", "latIsolation"], horizontalPull: ["verticalPull", "rearDelt"],
  latIsolation: ["verticalPull", "horizontalPull"], shrug: ["rearDelt", "horizontalPull"],
  biceps: ["horizontalPull", "verticalPull"], triceps: ["horizontalPush"],
  squat: ["lunge"], lunge: ["squat", "glute"], hinge: ["glute", "hamstringCurl"], glute: ["hinge", "lunge"],
  quadIsolation: ["squat", "lunge"], hamstringCurl: ["glute", "hinge"], calf: [],
  coreFlexion: ["coreRotation", "coreStability"], coreStability: ["coreFlexion", "coreRotation"],
  coreRotation: ["coreFlexion", "coreStability"],
};

// Urutan tampil: gerakan besar saat tenaga masih penuh, core paling akhir.
function displayOrder(pattern: MovementPattern): number {
  if (pattern.startsWith("core")) return 3;
  if (pattern === "calf") return 2;
  return isCompoundPattern(pattern) ? 0 : 1;
}

/**
 * Otot fokus mengambil 1 slot tambahan (2 untuk sesi 8+ gerakan) dari slot
 * prioritas terendah, tetapi tidak pernah melebihi setengah isi sesi.
 */
function slotsForSession(key: SessionKey, limit: number, focuses: CoachMuscleFocus[], sessionIndex: number): MovementPattern[] {
  const template = sessionSlots[key];
  const balanced = template.slice(0, limit);
  const rotated = focuses.map((_, index) => focuses[(index + sessionIndex) % focuses.length]);
  const relevant = rotated
    .map((focus) => focus === "legs" && /^(full|legs|lower)/.test(key)
      ? focusPatterns.legs
      : focusPatterns[focus].filter((pattern) => template.includes(pattern)))
    .filter((patterns) => patterns.length > 0);
  const extraCount = !relevant.length || limit < 4 ? 0 : limit >= 8 ? 2 : 1;
  if (!extraCount) return balanced;

  const slots = template.slice(0, limit - extraCount);
  const uses = (pattern: MovementPattern) => slots.filter((item) => item === pattern).length;
  for (let index = 0; index < extraCount; index += 1) {
    const patterns = relevant[index % relevant.length];
    const share = slots.filter((item) => patterns.includes(item)).length;
    // Sesi kaki memang seluruhnya kaki, jadi batas porsi hanya untuk sesi lain.
    const capped = !/^(legs|lower)/.test(key) && share >= Math.floor(limit / 2);
    // Jika semua pola sudah ada, tambah isolasi agar tidak menumpuk gerakan berat.
    const extra = [...patterns].sort((a, b) =>
      uses(a) - uses(b) || (uses(a) > 0 ? Number(isCompoundPattern(a)) - Number(isCompoundPattern(b)) : 0))[0];
    slots.push(capped ? template[limit - extraCount + index] : extra);
  }
  return slots;
}

/** Alat yang tersirat dari nama gerakan tetapi tidak tercatat pada metadata katalog. */
function hasImpliedEquipment(item: ExerciseCatalogItem, selected: CoachEquipmentId[]): boolean {
  const name = `${item.name} ${item.sourceName}`.toLowerCase();
  const equipment = item.equipment.toLowerCase();
  const usesOwnFrame = ["leverage machine", "lever machine", "sled machine", "assisted"].includes(equipment);
  if (usesOwnFrame) return true;
  if (/pull-?up|pull up|chin-?up|\bchin\b|hanging|muscle-?up|muscle up|inverted row|front lever|back lever/.test(name) &&
    !selected.includes("pullup_bar")) return false;
  if (/\bdips?\b/.test(name) && !/bench|floor/.test(name) &&
    !selected.includes("pullup_bar") && !selected.includes("machines")) return false;
  const freeWeight = ["dumbbell", "barbell", "ez barbell", "olympic barbell", "kettlebell", "weighted"].includes(equipment);
  const needsBench = /bench/.test(name) ||
    (/step-up|decline sit-up|decline crunch|hyperextension/.test(name)) ||
    (freeWeight && !/floor/.test(name) &&
      (/incline|decline|preacher|lying|pullover|skull|single leg split squat/.test(name) || /(^|\s)(dumbbell|barbell) fly/.test(name)));
  return !needsBench || selected.includes("bench");
}

export function isCoachExerciseEquipmentAllowed(
  item: ExerciseCatalogItem,
  equipmentIds?: CoachEquipmentId[],
  equipmentAccess: CoachEquipmentAccess = "full_gym",
): boolean {
  const equipment = item.equipment.toLowerCase();
  const selected = equipmentIds;
  if (!selected?.length) {
    if (equipmentAccess === "bodyweight") return equipment === "body weight" && hasImpliedEquipment(item, ["bodyweight"]);
    if (equipmentAccess === "home_gym") return ["body weight", "dumbbell", "band", "kettlebell", "barbell"].includes(equipment);
    return true;
  }
  if (!hasImpliedEquipment(item, selected)) return false;
  if (equipment === "body weight") {
    return selected.includes("bodyweight") || (selected.includes("pullup_bar") && /pull-?up|chin-?up/i.test(`${item.name} ${item.sourceName}`));
  }
  const equipmentMap: Record<string, CoachEquipmentId[]> = {
    dumbbell: ["dumbbells"], barbell: ["barbell"], "ez barbell": ["barbell"], "olympic barbell": ["barbell"], "trap bar": ["barbell"],
    band: ["bands"], "resistance band": ["bands"], cable: ["cable_machine"],
    "lever machine": ["machines"], "leverage machine": ["machines"], "smith machine": ["machines"],
    "sled machine": ["machines"], assisted: ["machines"], kettlebell: ["kettlebell"], rope: ["cable_machine"],
    weighted: ["dumbbells", "barbell", "kettlebell"],
  };
  const requirements = equipmentMap[equipment];
  return Boolean(requirements?.some((id) => selected.includes(id)));
}

export function isCoachExerciseEligible(item: ExerciseCatalogItem): boolean {
  // Bola, bosu, dan arm blaster tidak ada di pilihan alat, jadi jangan disarankan.
  return !/stretch|warm.?up|cardio|jumping jack|left hook.*boxing|exercise ball|stability ball|bosu|arm blaster/i
    .test(`${item.name} ${item.sourceName}`) && item.category !== "cardio";
}

/** Alternatives stay within the same primary target muscle and selected equipment. */
export function getCoachExerciseAlternatives(
  catalog: ExerciseCatalogItem[],
  currentId: string,
  equipmentIds: CoachEquipmentId[] | undefined,
  equipmentAccess: CoachEquipmentAccess,
  excludedIds: Set<string> = new Set(),
): ExerciseCatalogItem[] {
  const current = catalog.find((item) => item.id === currentId);
  if (!current) return [];
  const pattern = getMovementPattern(current);
  // Pola gerakan yang sama lebih dulu, lalu gerakan pilihan lain, lalu katalog.
  const closeness = (item: ExerciseCatalogItem) => {
    const patterns = getPoolItems(item).map((entry) => entry.pattern);
    return pattern && patterns.includes(pattern) ? 2 : patterns.length ? 1 : 0;
  };
  const poolRank = (item: ExerciseCatalogItem) =>
    getPoolItems(item).find((entry) => entry.pattern === pattern)?.rank ?? Number.MAX_SAFE_INTEGER;
  return catalog
    .filter((item) => item.id !== current.id)
    .filter((item) => item.category === current.category && item.target === current.target)
    .filter((item) => !excludedIds.has(item.id))
    .filter(isCoachExerciseEligible)
    .filter((item) => isCoachExerciseEquipmentAllowed(item, equipmentIds, equipmentAccess))
    .sort((a, b) => closeness(b) - closeness(a) || poolRank(a) - poolRank(b) || Number(b.popular) - Number(a.popular) || a.name.localeCompare(b.name));
}

const experienceLevel: Record<CoachTrainingExperience, number> = { beginner: 1, intermediate: 2, advanced: 3 };

type Candidate = { item: ExerciseCatalogItem; score: number };

/** Skor kecil = lebih disarankan. Dasarnya urutan pool, lalu disesuaikan profil. */
function rankCandidates(
  available: ExerciseCatalogItem[],
  pattern: MovementPattern,
  input: CoachProgramRecommendationInput,
): Candidate[] {
  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (const item of available) {
    const entry = getPoolItems(item).find((poolItem) => poolItem.pattern === pattern);
    // Katalog punya beberapa entri dengan sourceName sama; pakai yang pertama.
    if (!entry || entry.level > experienceLevel[input.trainingExperience] || seen.has(item.sourceName)) continue;
    seen.add(item.sourceName);
    let score = entry.rank;
    if (isCompoundPattern(pattern)) {
      const barbell = item.equipment.includes("barbell");
      if (barbell && input.goalType === "build_strength") score -= 4;
      if (barbell && input.trainingExperience === "beginner") score += 3;
      if (barbell && input.trainingExperience === "advanced") score -= 1;
      if ((input.goalType === "lose_fat" || input.goalType === "general_fitness") &&
        ["dumbbell", "kettlebell", "body weight"].includes(item.equipment)) score -= 1;
    }
    candidates.push({ item, score });
  }
  return candidates.sort((a, b) => a.score - b.score || a.item.id.localeCompare(b.item.id));
}

export function getCoachProgramRecommendation(input: CoachProgramRecommendationInput): CoachProgramRecommendation {
  const variation = Number.isInteger(input.variation) && (input.variation ?? 0) >= 0
    ? input.variation as number
    : 0;
  const decision = decideWeeklySessions({ target: input.weeklySessionTarget, duration: input.sessionDurationMinutes, experience: input.trainingExperience });
  const sessions = Math.max(1, Math.min(6, decision.sessions));
  const split = chooseSplit(input, sessions);
  const limit = resolveExerciseCount(input);
  const balanced = input.focuses.length === MUSCLE_FOCUS_COUNT;
  const available = input.catalog.filter((item) =>
    isCoachExerciseEquipmentAllowed(item, input.equipmentIds, input.equipmentAccess) && isCoachExerciseEligible(item),
  );
  const rankedByPattern = new Map<MovementPattern, Candidate[]>();
  const candidatesFor = (pattern: MovementPattern) => {
    let ranked = rankedByPattern.get(pattern);
    if (!ranked) {
      ranked = rankCandidates(available, pattern, input);
      rankedByPattern.set(pattern, ranked);
    }
    return ranked;
  };

  const selectedAcrossWeek = new Set<string>();
  const programs = split.keys.map((key, sessionIndex) => {
    const selected: { item: ExerciseCatalogItem; pattern: MovementPattern }[] = [];

    const pick = (pattern: MovementPattern): boolean => {
      const unused = candidatesFor(pattern).filter(({ item }) => !selected.some((entry) => entry.item.id === item.id));
      if (!unused.length) return false;
      // Dalam satu sesi, pola yang sama memakai alat berbeda agar tidak muncul
      // dua versi gerakan yang hampir identik. Antar sesi, utamakan yang baru.
      const usedEquipment = new Set(selected.filter((entry) => entry.pattern === pattern).map((entry) => entry.item.equipment));
      const varied = unused.filter(({ item }) => !usedEquipment.has(item.equipment));
      const base = varied.length ? varied : unused;
      const fresh = base.filter(({ item }) => !selectedAcrossWeek.has(item.id));
      const choices = fresh.length ? fresh : base;
      const { item } = choices[variation % choices.length];
      selected.push({ item, pattern });
      selectedAcrossWeek.add(item.id);
      return true;
    };

    const slots = slotsForSession(key, limit, balanced ? [] : input.focuses, sessionIndex);
    for (const slot of slots) {
      if (!pick(slot)) patternFallbacks[slot].some(pick);
    }
    // Slot yang tetap kosong diisi pola lain dari sesi yang sama bila ada.
    for (const pattern of sessionSlots[key]) {
      if (selected.length >= limit) break;
      pick(pattern);
    }

    const ordered = selected
      .map((entry, index) => ({ ...entry, index }))
      .sort((a, b) => displayOrder(a.pattern) - displayOrder(b.pattern) || a.index - b.index);
    return {
      name: `Coach · ${sessionNames[key]}`,
      exercises: ordered.map(({ item }) => item.name),
      exerciseIds: ordered.map(({ item }) => item.id),
    };
  });
  const availableEquipment = [...new Set(available.map((item) => item.equipment))];
  return {
    variant: variation,
    splitName: split.name,
    exercisesPerSession: limit,
    programs,
    restDays: 7 - sessions,
    reasons: [
      `Tujuan dipilih: ${goalLabels[input.goalType]}.`,
      input.focuses.length === 0
        ? "Tidak ada otot khusus yang diprioritaskan; program dibuat seimbang."
        : input.focuses.length === MUSCLE_FOCUS_COUNT
          ? "Semua otot dipilih; program dibuat seimbang."
          : `Fokus prioritas: ${input.focuses.map((focus) => focusLabels[focus]).join(", ")}.`,
      ...decision.reasons,
      `${available.length} gerakan dari katalog tersedia setelah dicocokkan dengan alat pilihan.`,
      `Setiap gerakan menyimpan ID katalog agar tutorial dan pencatatan memakai item yang sama${availableEquipment.length ? ` (${availableEquipment.slice(0, 4).join(", ")})` : ""}.`,
    ],
    fuzzyConfidence: decision.confidence,
    summary: `${split.name} · ${sessions} sesi/minggu · ${limit} gerakan/sesi`,
  };
}
