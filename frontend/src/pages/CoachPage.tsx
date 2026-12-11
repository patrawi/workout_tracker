import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Sparkles,
  BookOpen,
  ChevronRight,
  MessageSquare,
  ClipboardList,
  Edit3,
  History,
} from "lucide-react";
import { useCoach } from "@/features/coach/hooks/useCoach";
import { SUGGESTIONS } from "@/features/coach/coach.utils";
import {
  Bubble,
  TypingDots,
  ChatInput,
} from "@/features/coach/components/ChatParts";
import { CoachPersona } from "@/features/coach/components/CoachPersona";
import { KnowledgeDrawer } from "@/features/coach/components/KnowledgeDrawer";
import { PlanView } from "@/features/coach/components/PlanView";
import { KnowledgeEditorDrawer } from "@/features/coach/components/KnowledgeEditorDrawer";
import { ChatHistoryDrawer } from "@/features/coach/components/ChatHistoryDrawer";
import {
  loadSessions,
  saveSessions,
  type CoachChatSession,
} from "@/features/coach/coachHistory";
import { KB_CATEGORIES, KB_ARTICLES } from "@/features/coach/data/knowledge";

type CoachTab = "chat" | "plan";

const COACH_TABS = [
  { id: "chat", label: "Chat", Icon: MessageSquare },
  { id: "plan", label: "Plan", Icon: ClipboardList },
] as const;

interface DrawerState {
  open: boolean;
  id: string | null;
  cat?: string;
}

interface CoachLocationState {
  initialMessage?: string;
}

export default function CoachPage() {
  const { messages, send, newChat, resume, typing } = useCoach();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState<DrawerState>({ open: false, id: null });
  const [tab, setTab] = useState<CoachTab>("chat");
  const [editorOpen, setEditorOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessions, setSessions] = useState<CoachChatSession[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const initialMessageSentRef = useRef(false);
  const started = messages.length > 0;

  const openHistory = () => {
    setSessions(loadSessions());
    setHistoryOpen(true);
  };
  const handleResume = (session: CoachChatSession) => {
    resume(session.messages);
    // Resumed chat moves back into the current slot, out of the archive.
    setSessions((list) => {
      const rest = list.filter((s) => s.id !== session.id);
      saveSessions(rest);
      return rest;
    });
    setHistoryOpen(false);
  };
  const handleDeleteSession = (id: string) => {
    setSessions((list) => {
      const rest = list.filter((s) => s.id !== id);
      saveSessions(rest);
      return rest;
    });
  };
  // While streaming, the last coach bubble is empty until the first token —
  // show the typing dots in its place, not alongside it.
  const last = messages[messages.length - 1];
  const waiting = typing && last?.role === "coach" && !last.text && !last.reasoning && !last.proposal && !last.prescription;

  // Auto-follow the stream only when the user is already near the bottom.
  // Otherwise every streamed token would yank the viewport down and fight a
  // user who scrolled up to read the thinking panel.
  useEffect(() => {
    const root = document.scrollingElement || document.documentElement;
    const nearBottom =
      root.scrollHeight - root.scrollTop - root.clientHeight < 120;
    if (nearBottom) bottomRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages, typing]);

  useEffect(() => {
    const state = location.state as CoachLocationState | null;
    const initialMessage = state?.initialMessage;
    if (!initialMessage || initialMessageSentRef.current) return;

    initialMessageSentRef.current = true;
    send(initialMessage);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, send]);

  return (
    <div className="relative">
      {/* Persistent header: AI Coach brand left, Chat | Plan pill right */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-2 pb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 font-extrabold text-xl text-[var(--foreground)]">
          <span
            className="grid place-items-center w-9 h-9 rounded-xl text-[var(--primary-foreground)] shrink-0"
            style={{ background: "linear-gradient(150deg,oklch(0.78 0.16 162),oklch(0.5 0.11 160))" }}
            aria-hidden="true"
          >
            <Sparkles className="w-4 h-4" />
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">AI Coach</h1>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[var(--border)] bg-[var(--card)] w-full sm:w-auto">
          {COACH_TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 min-h-11 sm:min-h-9 rounded-lg text-sm font-semibold transition-colors border ${
                tab === id
                  ? "text-[var(--primary)] border-[var(--accent-border)] bg-[var(--accent-surface)]"
                  : "text-[var(--muted-foreground)] border-transparent hover:text-[var(--foreground)]"
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "plan" ? (
        <div className="pb-5">
          <PlanView />
        </div>
      ) : (
        <>
          <div className="pb-5">
            {/* min-w-0 + explicit minmax(0,1fr) track: implicit grid columns are
                minmax(auto,1fr), so a wide Markdown table inside a bubble would
                otherwise blow the whole page past the viewport on mobile. */}
            <div className="max-w-4xl mx-auto px-4 sm:px-6 min-w-0">
              {!started ? (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pt-2 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[var(--muted-foreground)] text-sm sm:text-base">
                      Ask about your training, nutrition, or technique — in Thai
                      or English. I read your logs.
                    </p>
                    <button
                      type="button"
                      onClick={openHistory}
                      aria-label="Chat history"
                      title="Chat history"
                      className="flex-none grid place-items-center w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      <History className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>

                  <CoachPersona onPlanWeek={() => send("Plan my week")} />

                  {/* Suggestions */}
                  <div>
                    <div className="text-[13px] text-[var(--muted-foreground)] font-semibold mb-3 uppercase tracking-wide">
                      Try asking
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {SUGGESTIONS.map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => send(s.en)}
                          className="flex flex-col items-start text-left p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/40 transition cursor-pointer"
                        >
                          <span className="text-[15px] font-semibold text-[var(--foreground)]">
                            {s.short}
                          </span>
                          <span className="text-[13px] text-[var(--muted-foreground)] mt-1">
                            {s.th}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Knowledge base entry */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="text-[13px] text-[var(--muted-foreground)] font-semibold uppercase tracking-wide">
                        Knowledge base
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setEditorOpen(true)}
                          className="inline-flex items-center gap-1.5 text-[var(--primary)] font-semibold text-[13px] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit doc
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDrawer({ open: true, id: null, cat: "concepts" })
                          }
                          className="inline-flex items-center gap-1.5 text-[var(--primary)] font-semibold text-[13px] cursor-pointer"
                        >
                          Browse all <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {KB_CATEGORIES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setDrawer({ open: true, id: null, cat: c.id })
                          }
                          className="flex items-center gap-3 text-left p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/40 transition cursor-pointer"
                        >
                          <span className="text-xl">{c.emoji}</span>
                          <span className="min-w-0">
                            <span className="block text-[14.5px] font-bold text-[var(--foreground)]">
                              {c.title}
                            </span>
                            <span className="block text-xs text-[var(--muted-foreground)] mt-0.5">
                              {KB_ARTICLES[c.id]?.length ?? 0} articles
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-2 min-w-0">
                  <div className="flex flex-wrap justify-end items-center gap-2">
                    <button
                      type="button"
                      onClick={openHistory}
                      aria-label="Chat history"
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-3.5 rounded-full border border-[var(--border)] bg-white/5 text-[var(--foreground)] font-semibold text-[13px] cursor-pointer hover:brightness-110 transition"
                    >
                      <History className="w-3.5 h-3.5" aria-hidden="true" /> History
                    </button>
                    <button
                      type="button"
                      onClick={newChat}
                      className="inline-flex items-center justify-center min-h-11 sm:min-h-9 px-3.5 rounded-full border border-[var(--border)] bg-white/5 text-[var(--foreground)] font-semibold text-[13px] cursor-pointer hover:brightness-110 transition"
                    >
                      New chat
                    </button>
                  </div>
                  {messages.map((m, i) =>
                    m.role === "coach" && !m.text && !m.reasoning && !m.proposal && !m.prescription ? null : (
                      <Bubble key={i} m={m} />
                    )
                  )}
                  {waiting && <TypingDots />}
                  <div ref={bottomRef} />
                </div>
              )}
            </div>
          </div>

          {/* Input bar */}
          <div className="border-t border-[var(--border)] pt-4 pb-2">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 flex items-end gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setDrawer({ open: true, id: null })}
                title="Knowledge base"
                aria-label="Open knowledge base"
                className="flex-none grid place-items-center w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer mb-8"
              >
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </button>
              <div className="flex-1 min-w-0">
                <ChatInput onSend={send} disabled={typing} />
              </div>
            </div>
          </div>
        </>
      )}

      <KnowledgeDrawer
        open={drawer.open}
        articleId={drawer.id}
        initialCat={drawer.cat}
        onClose={() => setDrawer({ open: false, id: null })}
      />

      <KnowledgeEditorDrawer
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
      />

      <ChatHistoryDrawer
        open={historyOpen}
        sessions={sessions}
        onClose={() => setHistoryOpen(false)}
        onResume={handleResume}
        onDelete={handleDeleteSession}
      />
    </div>
  );
}
