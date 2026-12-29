import type { ExerciseCatalogItem } from "./exerciseCatalog";

// Target otot di katalog terlalu kasar untuk menyusun program (squat dan
// deadlift sama-sama "glutes"). Daftar ini mengelompokkan gerakan umum per pola,
// berurutan dari yang paling disarankan. Kunci memakai `sourceName` katalog.

export type MovementPattern =
  | "horizontalPush" | "inclinePush" | "verticalPush" | "chestIsolation"
  | "verticalPull" | "horizontalPull" | "latIsolation" | "shrug"
  | "lateralRaise" | "rearDelt" | "biceps" | "triceps"
  | "squat" | "hinge" | "lunge" | "glute" | "quadIsolation" | "hamstringCurl" | "calf"
  | "coreFlexion" | "coreStability" | "coreRotation";

/** 1 = semua tingkat, 2 = sudah pernah latihan, 3 = berpengalaman. */
export type MovementLevel = 1 | 2 | 3;

type PoolEntry = string | [sourceName: string, level: MovementLevel];

const POOLS: Record<MovementPattern, PoolEntry[]> = {
  horizontalPush: [
    "barbell bench press", "dumbbell bench press", "lever chest press", "push-up", "smith bench press",
    "cable seated chest press", "cable bench press", ["chest dip", 2], "band bench press", "resistance band seated chest press",
    "kettlebell one arm floor press", "incline push-up", "kneeling push-up (male)", "wide hand push up", ["decline push-up", 2],
  ],
  inclinePush: [
    "dumbbell incline bench press", "barbell incline bench press", "lever incline chest press", "smith incline bench press",
    "cable incline bench press", "dumbbell incline hammer press", ["decline push-up", 2],
  ],
  chestIsolation: [
    "lever seated fly", "cable cross-over variation", "dumbbell fly", "cable low fly", "dumbbell incline fly", "cable middle fly",
  ],
  verticalPush: [
    "dumbbell seated shoulder press", "barbell seated overhead press", "lever shoulder press", "smith seated shoulder press",
    "dumbbell standing overhead press", ["dumbbell arnold press", 2], "cable shoulder press", "kettlebell two arm military press",
    "kettlebell seated press", "band shoulder press", "resistance band seated shoulder press", ["handstand push-up", 3],
  ],
  lateralRaise: [
    "dumbbell lateral raise", "cable lateral raise", "lever lateral raise", "dumbbell seated lateral raise",
    "cable one arm lateral raise", "dumbbell one arm lateral raise", "band front lateral raise",
  ],
  rearDelt: [
    "cable rear delt row (with rope)", "lever seated reverse fly", "dumbbell rear fly", "dumbbell reverse fly",
    "cable standing cross-over high reverse fly", "dumbbell rear lateral raise", "band reverse fly", "band standing rear delt row",
  ],
  verticalPull: [
    "cable lat pulldown full range of motion", "lever front pulldown", ["pull-up", 2], ["chin-up", 2], "cable pulldown",
    "cable underhand pulldown", "lever reverse grip lateral pulldown", "assisted pull-up", "band assisted pull-up",
    ["pull up (neutral grip)", 2], "band kneeling one arm pulldown", "band close-grip pulldown", ["wide grip pull-up", 3],
  ],
  horizontalPull: [
    "cable low seated row", "dumbbell one arm bent-over row", "barbell bent over row", "lever seated row", "lever reverse t-bar row",
    "dumbbell incline row", "cable seated wide-grip row", "dumbbell bent over row", "inverted row", "smith bent over row",
    "kettlebell one arm row", ["barbell pendlay row", 3], "band one arm standing low row", "resistance band seated straight back row",
    "inverted row bent knees", "bodyweight standing row (with towel)", "bodyweight squatting row (with towel)",
  ],
  latIsolation: [
    "cable straight arm pulldown", "cable straight arm pulldown (with rope)", "lever pullover", "dumbbell pullover", "barbell pullover",
  ],
  shrug: ["dumbbell shrug", "barbell shrug", "lever shrug", "cable shrug", "band shrug"],
  biceps: [
    "dumbbell alternate biceps curl", "barbell curl", "dumbbell hammer curl", "cable curl", "ez barbell curl",
    "dumbbell incline biceps curl", "lever preacher curl", "barbell preacher curl", "cable hammer curl (with rope)", "lever bicep curl",
    "dumbbell concentration curl", "band alternating biceps curl", "resistance band seated biceps curl", "band concentration curl",
    ["biceps pull-up", 2],
  ],
  triceps: [
    "cable pushdown (with rope attachment)", "dumbbell seated triceps extension", "barbell lying triceps extension skull crusher",
    "cable pushdown", "cable overhead triceps extension (rope attachment)", "lever triceps extension", "dumbbell lying triceps extension",
    "dumbbell kickback", ["barbell close-grip bench press", 2], ["triceps dip", 2], "close-grip push-up (on knees)", "bench dip (knees bent)",
    ["close-grip push-up", 2], ["diamond push-up", 2], "band side triceps extension",
  ],
  squat: [
    "barbell full squat", "sled 45в° leg press", "dumbbell goblet squat", "smith squat", ["barbell front squat", 2],
    "sled hack squat", "kettlebell goblet squat", "dumbbell squat", ["kettlebell front squat", 2], "band squat",
    "squat to overhead reach", ["jump squat", 2], ["single leg squat (pistol) male", 3],
  ],
  lunge: [
    "dumbbell lunge", "dumbbell single leg split squat", "dumbbell rear lunge", "dumbbell step-up", ["barbell lunge", 2],
    "smith single leg split squat", ["barbell rear lunge", 2], "walking lunge", "split squats", "forward lunge (male)",
    "band single leg split squat", "band step-up", "curtsey squat",
  ],
  hinge: [
    "barbell romanian deadlift", "dumbbell romanian deadlift", ["barbell deadlift", 2], "cable pull through (with rope)",
    "dumbbell stiff leg deadlift", ["barbell sumo deadlift", 2], ["kettlebell swing", 2], "band stiff leg deadlift", "band pull through",
    ["barbell good morning", 3],
  ],
  glute: [
    "barbell glute bridge", "cable standing hip extension", "lever reverse hyperextension", "low glute bridge on floor",
    "glute bridge march", "resistance band hip thrusts on knees (female)", "band bent-over hip extension", "reverse hyper on flat bench",
  ],
  quadIsolation: ["lever leg extension", "resistance band leg extension", ["sissy squat", 3]],
  hamstringCurl: [
    "lever lying leg curl", "lever seated leg curl", "lever kneeling leg curl", ["dumbbell lying femoral", 2],
    ["self assisted inverse leg curl (on floor)", 3],
  ],
  calf: [
    "lever standing calf raise", "barbell standing calf raise", "dumbbell standing calf raise", "lever seated calf raise",
    "sled calf press on leg press", "smith standing leg calf raise", "dumbbell single leg calf raise", "cable standing calf raise",
    "bodyweight standing calf raise", "standing calf raise (on a staircase)", "one leg floor calf raise", "band single leg calf raise",
  ],
  coreFlexion: [
    "cable kneeling crunch", "crunch floor", "reverse crunch", ["hanging leg raise", 2], "lever seated crunch",
    "lying leg raise flat bench", ["decline sit-up", 2], "tuck crunch", "3/4 sit-up",
  ],
  coreStability: [
    "front plank with twist", "dead bug", "band horizontal pallof press", "side bridge v. 2", "bodyweight incline side plank",
    "bridge - mountain climber (cross body)", "shoulder tap", ["weighted front plank", 2], ["barbell rollerout", 3],
  ],
  coreRotation: ["russian twist", "cable twist", "cross body crunch", "air bike", "band kneeling twisting crunch", ["weighted russian twist", 2]],
};

export type PoolItem = { pattern: MovementPattern; rank: number; level: MovementLevel };

const poolIndex = new Map<string, PoolItem[]>();
for (const [pattern, entries] of Object.entries(POOLS) as [MovementPattern, PoolEntry[]][]) {
  entries.forEach((entry, rank) => {
    const [sourceName, level] = typeof entry === "string" ? [entry, 1 as MovementLevel] : entry;
    poolIndex.set(sourceName, [...(poolIndex.get(sourceName) ?? []), { pattern, rank, level }]);
  });
}

export function listPooledSourceNames(): string[] {
  return [...poolIndex.keys()];
}

export function getPoolItems(item: ExerciseCatalogItem): PoolItem[] {
  return poolIndex.get(item.sourceName) ?? [];
}

export function getMovementPattern(item: ExerciseCatalogItem): MovementPattern | undefined {
  return getPoolItems(item)[0]?.pattern;
}

const COMPOUND_PATTERNS = new Set<MovementPattern>([
  "horizontalPush", "inclinePush", "verticalPush", "verticalPull", "horizontalPull", "squat", "hinge", "lunge",
]);

export function isCompoundPattern(pattern: MovementPattern): boolean {
  return COMPOUND_PATTERNS.has(pattern);
}
