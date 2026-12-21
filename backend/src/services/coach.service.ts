// src/services/coach.service.ts

import type { ConfigService } from "./config.service";
import type { AnalyticsService } from "./analytics.service";
import type { NutritionService } from "./nutrition.service";
import type { BodyweightService } from "./bodyweight.service";
import type { ProfileService } from "./profile.service";
import { createCoachClient, createDeepSeekCoachClient, type CoachClient, type CoachMessage } from "../coach/client";
import { buildCoachSystemPrompt } from "../coach/prompts";
import { buildCoachTools, type CoachPlanProposal, type CoachSessionPrescription } from "../coach/tools";
import { deepseekChatStream, type StreamDelta, type DeepSeekMessage } from "../llm/deepseek";
import { ExternalServiceError, NotFoundError, ValidationError, getErrorMessage } from "../lib/errors";
import { createChildLogger } from "../lib/logger";
import { getLocalDateString } from "../lib/date";
import type { createCoachPlanRepository, CoachPlanRow, CoachPlanInput } from "../repositories/coach-plan.repository";
import type { createCoachKnowledgeRepository, CoachKnowledgeRow } from "../repositories/coach-knowledge.repository";
import type {
  CoachChatRepository,
  CoachMessageRow,
  CoachThreadSummary,
  ImportMessageInput,
  ImportSessionInput,
} from "../repositories/coach-chat.repository";
import type { createWorkoutRepository } from "../repositories/workout.repository";
import type { GymAvailabilityDeps } from "../exercises/gym-availability";
import { COACH_CONTEXT_DAYS, COACH_NUTRITION_DAYS, DEEPSEEK_COACH_MODEL } from "../constants";

const logger = createChildLogger("coach-service");

const MAX_TOOL_ITERS = 5;

export const PLAN_DAY_TYPES = ["Push", "Pull", "Legs"] as const;
export type PlanDayType = (typeof PLAN_DAY_TYPES)[number];

export type CoachPlanGrouped = Record<PlanDayType, CoachPlanRow[]>;
export type CoachStreamEvent =
  | StreamDelta
  | { type: "plan_proposal"; proposal: CoachPlanProposal }
  | { type: "session_prescription"; prescription: CoachSessionPrescription };

export type CoachThreadStreamEvent =
  | {
      type: "thread";
      thread: CoachThreadSummary;
      user_message_id: number;
      assistant_message_id: number;
    }
  | CoachStreamEvent
  | { done: true }
  | { error: string };

export interface StartThreadTurnResult {
  thread: CoachThreadSummary;
  userMessageId: number;
  assistantMessageId: number;
  runStream(emit: (event: CoachThreadStreamEvent) => void): Promise<void>;
}

export interface CoachService {
  chat(messages: CoachMessage[], userId?: number): Promise<{ reply: string; reasoning?: string; proposal?: CoachPlanProposal; prescription?: CoachSessionPrescription }>;
  chatStream(messages: CoachMessage[], userId?: number): AsyncGenerator<CoachStreamEvent>;
  listThreads(userId: number, opts?: { limit?: number; offset?: number }): Promise<{ threads: CoachThreadSummary[]; hasMore: boolean }>;
  getThread(threadId: string, userId: number): Promise<{ thread: CoachThreadSummary; messages: CoachMessageRow[] }>;
  deleteThread(threadId: string, userId: number): Promise<{ ok: true }>;
  importThreads(userId: number, sessions: unknown): Promise<{ imported: number }>;
  startThreadTurn(params: { userId: number; threadId?: string; message: string }): Promise<StartThreadTurnResult>;
  getPlan(userId: number): Promise<CoachPlanGrouped>;
  savePlan(userId: number, dayType: string, exercises: CoachPlanInput[]): Promise<CoachPlanRow[]>;
  listKnowledge(): Promise<CoachKnowledgeRow[]>;
  addKnowledge(title: string, body: string): Promise<CoachKnowledgeRow>;
  updateKnowledge(id: number, data: { title?: string; body?: string }): Promise<CoachKnowledgeRow | null>;
  deleteKnowledge(id: number): Promise<void>;
  reorderKnowledge(ids: number[]): Promise<void>;
}

export interface CoachServiceDeps {
  analyticsService: AnalyticsService;
  nutritionService: NutritionService;
  bodyweightService: BodyweightService;
  profileService: ProfileService;
  coachPlanRepo: ReturnType<typeof createCoachPlanRepository>;
  coachKnowledgeRepo: ReturnType<typeof createCoachKnowledgeRepository>;
  /** Server-persisted chat history (PAT-64). Optional so legacy unit tests
   *  that only exercise chat/plan methods keep working unchanged. */
  coachChatRepo?: CoachChatRepository;
  workoutRepo: ReturnType<typeof createWorkoutRepository>;
  /** Gym equipment facts for the lookup_gym_equipment tool (ADR 0027). */
  gymEquipment: GymAvailabilityDeps;
}

const round = (n: number) => Math.round(n);

const TITLE_MAX_CHARS = 60;
const MAX_MESSAGE_CHARS = 10_000;
const MAX_IMPORT_SESSIONS = 50;
const MAX_IMPORT_MESSAGES_PER_SESSION = 100;

/** Chat title = first non-empty line, trimmed to 60 chars with an ellipsis. */
export function titleFromText(text: string): string {
  const firstLine =
    (typeof text === "string" ? text : "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "";
  if (!firstLine) return "New chat";
  return firstLine.length > TITLE_MAX_CHARS
    ? firstLine.slice(0, TITLE_MAX_CHARS - 1) + "…"
    : firstLine;
}

function sanitizeImportSession(session: unknown): ImportSessionInput | null {
  if (!session || typeof session !== "object") return null;
  const raw = session as Record<string, unknown>;
  const rawMessages = Array.isArray(raw.messages) ? raw.messages : [];
  if (rawMessages.length > MAX_IMPORT_MESSAGES_PER_SESSION) {
    throw new ValidationError(
      `Too many messages in a chat session (max ${MAX_IMPORT_MESSAGES_PER_SESSION})`,
    );
  }

  const messages: ImportMessageInput[] = [];
  for (const rawMessage of rawMessages) {
    if (!rawMessage || typeof rawMessage !== "object") continue;
    const message = rawMessage as Record<string, unknown>;
    const role: "user" | "coach" = message.role === "user" ? "user" : "coach";
    const text = typeof message.text === "string" ? message.text : "";
    const reasoning =
      typeof message.reasoning === "string" && message.reasoning.trim() !== ""
        ? message.reasoning
        : null;
    const proposal =
      message.proposal && typeof message.proposal === "object"
        ? (message.proposal as CoachPlanProposal)
        : null;
    const prescription =
      message.prescription && typeof message.prescription === "object"
        ? (message.prescription as CoachSessionPrescription)
        : null;
    const meaningful =
      text.trim() !== "" || reasoning !== null || proposal !== null || prescription !== null;
    if (!meaningful) continue;
    const createdAt = message.created_at;
    messages.push({
      role,
      text,
      reasoning,
      proposal,
      prescription,
      ...(typeof createdAt === "string" || typeof createdAt === "number"
        ? { created_at: createdAt }
        : {}),
    });
  }

  if (messages.length === 0) return null;
  const firstUserText =
    messages.find(
      (m) => m.role === "user" && typeof m.text === "string" && m.text.trim() !== "",
    )?.text ?? "";
  const providedTitle = typeof raw.title === "string" ? raw.title.trim() : "";
  const title = titleFromText(providedTitle || firstUserText);
  const updatedAt = raw.updatedAt;
  const createdAt = raw.createdAt;
  return {
    title,
    ...(typeof updatedAt === "string" || typeof updatedAt === "number" ? { updatedAt } : {}),
    ...(typeof createdAt === "string" || typeof createdAt === "number" ? { createdAt } : {}),
    messages,
  };
}

function sanitizeImportSessions(sessions: unknown): ImportSessionInput[] {
  if (!Array.isArray(sessions)) {
    throw new ValidationError("sessions must be an array");
  }
  if (sessions.length > MAX_IMPORT_SESSIONS) {
    throw new ValidationError(`Too many chat sessions to import (max ${MAX_IMPORT_SESSIONS})`);
  }
  const sanitized: ImportSessionInput[] = [];
  for (const session of sessions) {
    const clean = sanitizeImportSession(session);
    if (clean) sanitized.push(clean);
  }
  return sanitized;
}

/**
 * Assemble a compact, bounded grounding summary from the user's recent logs.
 * Reuses existing services — no new queries. Summarizes, never dumps rows.
 */
async function buildContext(deps: CoachServiceDeps, userId: number = 1): Promise<string> {
  const { analyticsService, nutritionService, bodyweightService, profileService } = deps;

  const [profile, volume, bodyweightLogs, nutritionDates] = await Promise.all([
    profileService.get(userId),
    analyticsService.getVolume(COACH_CONTEXT_DAYS, userId),
    bodyweightService.getLogs(COACH_CONTEXT_DAYS, userId),
    nutritionService.getDates(userId),
  ]);

  // Targets
  const targets =
    `Targets: protein ${profile.protein_target}g, carbs ${profile.carbs_target}g, ` +
    `fat ${profile.fat_target}g, calories ${profile.calories_intake} (TDEE ${profile.tdee}), ` +
    `bodyweight ${profile.weight_kg}kg.`;

  // Training volume by muscle (last COACH_CONTEXT_DAYS)
  const volumeLine = volume.length
    ? "Volume by muscle (last " +
      COACH_CONTEXT_DAYS +
      "d): " +
      volume
        .sort((a, b) => b.sets - a.sets)
        .map((v) => `${v.muscle_group} ${v.sets} sets`)
        .join(", ") +
      "."
    : `No training logged in the last ${COACH_CONTEXT_DAYS} days.`;

  // Nutrition averages over the most recent days with logs
  const recentDates = nutritionDates.slice(0, COACH_NUTRITION_DAYS);
  let nutritionLine = "No nutrition logged recently.";
  if (recentDates.length) {
    const days = await Promise.all(recentDates.map((d) => nutritionService.getByDate(d, userId)));
    const totals = days.map((rows) =>
      rows.reduce(
        (acc, r) => ({
          protein: acc.protein + r.protein,
          carbs: acc.carbs + r.carbs,
          fat: acc.fat + r.fat,
          calories: acc.calories + r.calories,
        }),
        { protein: 0, carbs: 0, fat: 0, calories: 0 }
      )
    );
    const n = totals.length;
    const avg = totals.reduce(
      (a, t) => ({
        protein: a.protein + t.protein / n,
        carbs: a.carbs + t.carbs / n,
        fat: a.fat + t.fat / n,
        calories: a.calories + t.calories / n,
      }),
      { protein: 0, carbs: 0, fat: 0, calories: 0 }
    );
    nutritionLine =
      `Nutrition avg (last ${n} logged day${n > 1 ? "s" : ""}): ` +
      `protein ${round(avg.protein)}g, carbs ${round(avg.carbs)}g, ` +
      `fat ${round(avg.fat)}g, calories ${round(avg.calories)}.`;
  }

  // Bodyweight trend
  let bodyweightLine = "No bodyweight logged recently.";
  const sorted = [...bodyweightLogs].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first && last) {
    const delta = last.weight_kg - first.weight_kg;
    const sign = delta > 0 ? "+" : "";
    bodyweightLine =
      `Bodyweight: ${last.weight_kg}kg now` +
      (sorted.length > 1
        ? ` (${sign}${delta.toFixed(1)}kg over ${sorted.length} logs since ${first.date}).`
        : ".");
  }

  return [targets, volumeLine, nutritionLine, bodyweightLine].join("\n");
}

async function loadCoachKnowledgeFromDB(
  repo: ReturnType<typeof createCoachKnowledgeRepository>,
): Promise<string> {
  const sections = await repo.list();
  return sections.map((s) => `# ${s.title}\n\n${s.body}`).join("\n\n");
}

// ── Plan helpers ────────────────────────────────────────────────────────────

function assertDayType(dayType: string): PlanDayType {
  if (!(PLAN_DAY_TYPES as readonly string[]).includes(dayType)) {
    throw new ValidationError(`day_type must be one of ${PLAN_DAY_TYPES.join(", ")}`);
  }
  return dayType as PlanDayType;
}

/**
 * Create the AI coach service. Mirrors ai.service's apiKey guard.
 */
export function createCoachService(
  config: ConfigService,
  deps: CoachServiceDeps
): CoachService {
  // Pick the coach LLM by provider; fall back to Gemini if DeepSeek isn't configured.
  let client: CoachClient | null = null;
  if (config.llmProvider === "deepseek" && config.deepseekApiKey) {
    client = createDeepSeekCoachClient(config.deepseekApiKey, DEEPSEEK_COACH_MODEL);
  } else if (config.geminiApiKey) {
    client = createCoachClient(config.geminiApiKey);
  } else {
    logger.warn("No LLM API key set (GEMINI_API_KEY / DEEPSEEK_API_KEY), coach will throw on use");
  }
  const provider = config.llmProvider === "deepseek" && config.deepseekApiKey ? "DeepSeek" : "Gemini";

  const getChatRepo = (): CoachChatRepository => {
    if (!deps.coachChatRepo) {
      throw new Error("Coach chat repository is not configured");
    }
    return deps.coachChatRepo;
  };

  const streamCoach = async function* (
    messages: CoachMessage[],
    userId: number,
  ): AsyncGenerator<CoachStreamEvent> {
    if (!config.deepseekApiKey) {
      throw new ExternalServiceError("DeepSeek", "DEEPSEEK_API_KEY is not set");
    }
    if (!messages.length) {
      throw new ExternalServiceError("Coach", "No messages provided");
    }
    try {
      const [contextSummary, knowledge] = await Promise.all([
        buildContext(deps, userId),
        loadCoachKnowledgeFromDB(deps.coachKnowledgeRepo),
      ]);
      const systemPrompt = buildCoachSystemPrompt({
        contextSummary,
        knowledge,
        today: getLocalDateString(),
      });
      const history: DeepSeekMessage[] = [
        { role: "system", content: systemPrompt },
        ...messages.map((m) => ({
          role: (m.role === "coach" ? "assistant" : "user") as "assistant" | "user",
          content: m.text,
        })),
      ];
      // Agentic streaming loop: stream a round, and if it ends in tool_calls,
      // run the tools, append the results, and stream the next round. Without
      // this the model's tool-call turn produced no answer and the UI hung.
      const tools = buildCoachTools(deps, userId);
      for (let i = 0; i < MAX_TOOL_ITERS; i++) {
        const result = yield* deepseekChatStream({
          apiKey: config.deepseekApiKey,
          model: DEEPSEEK_COACH_MODEL,
          thinking: true,
          messages: history,
          tools: tools.schemas,
        });
        if (!result.tool_calls?.length) return;

        history.push({
          role: "assistant",
          content: result.content ?? "",
          tool_calls: result.tool_calls,
        });
        for (const tc of result.tool_calls) {
          let toolResult: string;
          try {
            toolResult = await tools.run(tc.function.name, JSON.parse(tc.function.arguments));
          } catch (err) {
            toolResult = JSON.stringify({ error: String(err) });
          }
          for (const proposal of tools.drainPlanProposals()) {
            yield { type: "plan_proposal", proposal };
          }
          for (const prescription of tools.drainSessionPrescriptions()) {
            yield { type: "session_prescription", prescription };
          }
          history.push({ role: "tool", content: toolResult, tool_call_id: tc.id });
        }
      }
    } catch (error) {
      logger.error("Coach chat stream failed", { error: String(error) });
      throw new ExternalServiceError("DeepSeek", String(error));
    }
  };

  return {
    async chat(messages: CoachMessage[], userId: number = 1): Promise<{ reply: string; reasoning?: string; proposal?: CoachPlanProposal; prescription?: CoachSessionPrescription }> {
      if (!client) {
        throw new ExternalServiceError(provider, "No LLM API key is set");
      }
      if (!messages.length) {
        throw new ExternalServiceError("Coach", "No messages provided");
      }
      try {
        const [contextSummary, knowledge] = await Promise.all([
          buildContext(deps, userId),
          loadCoachKnowledgeFromDB(deps.coachKnowledgeRepo),
        ]);
        const systemPrompt = buildCoachSystemPrompt({
          contextSummary,
          knowledge,
          today: getLocalDateString(),
        });
        const tools = config.llmProvider === "deepseek" && config.deepseekApiKey
          ? buildCoachTools(deps, userId)
          : undefined;
        const chatClient = tools
          ? createDeepSeekCoachClient(config.deepseekApiKey, DEEPSEEK_COACH_MODEL, tools)
          : client;
        const reply = await chatClient.chat(systemPrompt, messages);
        const proposal = tools?.drainPlanProposals().at(-1);
        const prescription = tools?.drainSessionPrescriptions().at(-1);
        return { reply: reply.text, reasoning: reply.reasoning, proposal, prescription };
      } catch (error) {
        logger.error("Coach chat failed", { error: String(error) });
        throw new ExternalServiceError(provider, String(error));
      }
    },

    async *chatStream(messages: CoachMessage[], userId: number = 1): AsyncGenerator<CoachStreamEvent> {
      yield* streamCoach(messages, userId);
    },

    async listThreads(userId: number, opts?: { limit?: number; offset?: number }) {
      return getChatRepo().listThreads(userId, opts);
    },

    async getThread(threadId: string, userId: number) {
      const result = await getChatRepo().getThreadWithMessages(threadId, userId);
      if (!result) throw new NotFoundError("Chat thread");
      return result;
    },

    async deleteThread(threadId: string, userId: number) {
      const deleted = await getChatRepo().deleteThread(threadId, userId);
      if (!deleted) throw new NotFoundError("Chat thread");
      return { ok: true as const };
    },

    async importThreads(userId: number, sessions: unknown) {
      const sanitized = sanitizeImportSessions(sessions);
      if (sanitized.length === 0) return { imported: 0 };
      const created = await getChatRepo().importThreads(userId, sanitized);
      return { imported: Array.isArray(created) ? created.length : sanitized.length };
    },

    async startThreadTurn({ userId, threadId, message }): Promise<StartThreadTurnResult> {
      const cleanMessage = typeof message === "string" ? message.trim() : "";
      if (!cleanMessage) {
        throw new ValidationError("Message cannot be empty");
      }
      if (cleanMessage.length > MAX_MESSAGE_CHARS) {
        throw new ValidationError(`Message is too long (max ${MAX_MESSAGE_CHARS} characters)`);
      }
      if (!config.deepseekApiKey) {
        throw new ExternalServiceError("DeepSeek", "DEEPSEEK_API_KEY is not set");
      }

      const repo = getChatRepo();
      const cleanThreadId = typeof threadId === "string" && threadId.trim() ? threadId : undefined;
      const turn = await repo.startTurn({
        userId,
        threadId: cleanThreadId,
        title: titleFromText(cleanMessage),
        userText: cleanMessage,
      });

      const { thread, userMessage, assistantMessage, contextMessages } = turn;
      const userMessageId = userMessage.id;
      const assistantMessageId = assistantMessage.id;
      const streamContext: CoachMessage[] =
        contextMessages && contextMessages.length > 0
          ? contextMessages
          : [{ role: "user", text: cleanMessage }];

      const runStream = async (emit: (event: CoachThreadStreamEvent) => void): Promise<void> => {
        const safeEmit = (event: CoachThreadStreamEvent) => {
          try {
            emit(event);
          } catch (error) {
            // A disconnected client must never interrupt the LLM loop or the
            // final persistence below.
            logger.warn("Coach chat stream emitter failed; continuing", {
              error: String(error),
              threadId: thread.id,
            });
          }
        };

        safeEmit({
          type: "thread",
          thread,
          user_message_id: userMessageId,
          assistant_message_id: assistantMessageId,
        });

        let text = "";
        let reasoning = "";
        let proposal: CoachPlanProposal | undefined;
        let prescription: CoachSessionPrescription | undefined;

        try {
          for await (const delta of streamCoach(streamContext, userId)) {
            safeEmit(delta);
            if (delta.type === "reasoning") {
              reasoning += delta.text;
            } else if (delta.type === "content") {
              text += delta.text;
            } else if (delta.type === "plan_proposal") {
              proposal = delta.proposal;
            } else if (delta.type === "session_prescription") {
              prescription = delta.prescription;
            }
          }

          await repo.completeAssistantMessage({
            messageId: assistantMessageId,
            threadId: thread.id,
            text,
            reasoning: reasoning || null,
            proposal: proposal ?? null,
            prescription: prescription ?? null,
            status: "complete",
          });
          safeEmit({ done: true });
        } catch (error) {
          const errMsg = getErrorMessage(error);
          logger.error("Coach thread stream failed", {
            error: errMsg,
            threadId: thread.id,
          });
          const finalText = text || `⚠️ ${errMsg}`;
          try {
            await repo.completeAssistantMessage({
              messageId: assistantMessageId,
              threadId: thread.id,
              text: finalText,
              reasoning: reasoning || null,
              proposal: proposal ?? null,
              prescription: prescription ?? null,
              status: "error",
            });
          } catch (persistError) {
            logger.error("Failed to persist coach thread error", {
              error: String(persistError),
              threadId: thread.id,
            });
          }
          safeEmit({ error: errMsg });
        }
      };

      return {
        thread,
        userMessageId,
        assistantMessageId,
        runStream,
      };
    },

    async getPlan(userId: number): Promise<CoachPlanGrouped> {
      const rows = await deps.coachPlanRepo.getAll(userId);
      const grouped: CoachPlanGrouped = { Push: [], Pull: [], Legs: [] };
      for (const row of rows) {
        if (row.day_type in grouped) grouped[row.day_type as PlanDayType].push(row);
      }
      return grouped;
    },

    async savePlan(userId: number, dayType: string, exercises: CoachPlanInput[]): Promise<CoachPlanRow[]> {
      const day = assertDayType(dayType);
      return deps.coachPlanRepo.replaceDayType(day, exercises, userId);
    },

    async listKnowledge() {
      return deps.coachKnowledgeRepo.list();
    },

    async addKnowledge(title: string, body: string) {
      return deps.coachKnowledgeRepo.create(title, body);
    },

    async updateKnowledge(id: number, data: { title?: string; body?: string }) {
      return deps.coachKnowledgeRepo.update(id, data);
    },

    async deleteKnowledge(id: number) {
      await deps.coachKnowledgeRepo.delete(id);
    },

    async reorderKnowledge(ids: number[]) {
      await deps.coachKnowledgeRepo.reorder(ids);
    },
  };
}
