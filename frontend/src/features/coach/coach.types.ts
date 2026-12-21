export type CoachRole = "user" | "coach";
export type CoachMessageStatus = "streaming" | "complete" | "error";

export interface CoachMessage {
  id?: number;
  role: CoachRole;
  text: string;
  reasoning?: string;
  proposal?: PlanProposal;
  prescription?: SessionPrescription;
  status?: CoachMessageStatus;
  created_at?: string;
}

export interface CoachThreadSummary {
  id: string;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface CoachThreadDetail {
  thread: CoachThreadSummary;
  messages: CoachMessage[];
}

export interface CoachThreadListResponse {
  threads: CoachThreadSummary[];
  hasMore: boolean;
}

export interface LegacyImportSession {
  title?: string;
  updatedAt?: number | string;
  createdAt?: number | string;
  messages: CoachMessage[];
}

export type PlanDayType = "Push" | "Pull" | "Legs";
export const PLAN_DAY_TYPES: PlanDayType[] = ["Push", "Pull", "Legs"];
export type UpperSourceDayType = Extract<PlanDayType, "Push" | "Pull">;
export type ExerciseRole = "compound" | "isolation";
export type ProgressionLadder = "double_12" | "double_15" | "bodyweight_high_rep";

// The editable fields of a plan exercise (what gets saved).
export interface PlanExercise {
  position: number;
  exercise_name: string;
  is_bodyweight: boolean;
  target_weight: number | null;
  sets: number;
  rep_low: number;
  rep_high: number;
  rpe_low: number;
  rpe_high: number;
  exercise_role: ExerciseRole;
  progression_ladder: ProgressionLadder;
  notes: string;
}

export interface PlanProposal {
  day_type: PlanDayType;
  exercises: PlanExercise[];
}

export interface SessionPrescriptionExercise extends PlanExercise {
  source_day_type: UpperSourceDayType;
}

export interface SessionPrescription {
  kind: "upper_flex";
  title: string;
  exercises: SessionPrescriptionExercise[];
}

export interface PlanRow extends PlanExercise {
  id: number;
  day_type: string;
  updated_at: string | null;
}

export type CoachPlanGrouped = Record<PlanDayType, PlanRow[]>;

export type CoachStreamEvent =
  | {
      type: "thread";
      thread: CoachThreadSummary;
      user_message_id: number;
      assistant_message_id: number;
    }
  | { type: "reasoning" | "content"; text: string }
  | { type: "plan_proposal"; proposal: PlanProposal }
  | { type: "session_prescription"; prescription: SessionPrescription };

export interface CoachKnowledgeRow {
  id: number;
  title: string;
  body: string;
  position: number;
  updated_at: string | null;
}
