import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  Eye,
  EyeOff,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import ResponsiveDrawer from '../../components/ResponsiveDrawer.jsx';
import { CoachSkeleton } from '../../components/Skeletons.jsx';
import MarkdownRenderer from '../../components/ui/MarkdownRenderer.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { m, STAGGER_CONTAINER, STAGGER_ITEM } from '../../lib/motion.js';
import {
  COACH_MEMORY_CATEGORY_LABELS,
  COACH_MEMORY_CATEGORY_OPTIONS,
  formatScorePercent,
  formatShortDate,
} from '../growth/growth-helpers.js';

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';

const STARTER_CHIPS = [
  'How can I improve my readiness score this week?',
  'Make a 7-day study plan for my missing skills',
  'Which project should I build next for my target role?',
  'Review my profile and tell me if I am ready to apply',
];

const MAX_MESSAGE_LENGTH = 2000;

export default function CoachPage() {
  const { getToken } = useAuth();
  const { careerState } = useCareerState();
  const [searchParams, setSearchParams] = useSearchParams();

  const [messages, setMessages] = useState([]);
  const [contextSummary, setContextSummary] = useState(null);
  const [quickReplies, setQuickReplies] = useState([]);
  const [actionLinks, setActionLinks] = useState([]);
  const [memories, setMemories] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [failedMessageText, setFailedMessageText] = useState('');

  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);

  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState(null);
  const [memoryForm, setMemoryForm] = useState({ category: 'goal', title: '', content: '' });
  const [savingMemory, setSavingMemory] = useState(false);
  const [memoryFormError, setMemoryFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  const messagesEndRef = useRef(null);
  const composerRef = useRef(null);
  const appliedPromptRef = useRef('');

  useEffect(() => {
    const promptParam = (searchParams.get('prompt') || '').trim();
    if (!promptParam || appliedPromptRef.current === promptParam) return;
    appliedPromptRef.current = promptParam;
    setInputText(promptParam.slice(0, MAX_MESSAGE_LENGTH));
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('prompt');
    setSearchParams(nextParams, { replace: true });
    requestAnimationFrame(() => {
      composerRef.current?.focus();
    });
  }, [searchParams, setSearchParams]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  }, []);

  const loadChatData = useCallback(async (signal) => {
    try {
      const token = await getToken();
      const [chatRes, memoryRes] = await Promise.all([
        apiRequest('/chat', { token, signal }),
        apiRequest('/coach/memory', { token, signal }).catch(() => ({ items: [] })),
      ]);

      const loadedMessages = Array.isArray(chatRes?.messages) ? chatRes.messages : [];
      setMessages(loadedMessages);
      setContextSummary(chatRes?.contextSummary || null);
      setQuickReplies(Array.isArray(chatRes?.quickReplies) ? chatRes.quickReplies.slice(0, 3) : []);
      setActionLinks(Array.isArray(chatRes?.actionLinks) ? chatRes.actionLinks.slice(0, 2) : []);
      setMemories(Array.isArray(memoryRes?.items) ? memoryRes.items : []);
      setLoadError('');
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setLoadError(requestError?.message || 'Could not load AI Career Guide.');
      }
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const controller = new AbortController();
    loadChatData(controller.signal);
    return () => controller.abort();
  }, [loadChatData]);

  // Auto-grow composer textarea smoothly up to 140px
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight))}px`;
  }, [inputText]);

  const sendMessage = useCallback(
    async (rawText) => {
      const trimmed = String(rawText || '').trim();
      if (!trimmed || isSending) return;
      if (trimmed.length > MAX_MESSAGE_LENGTH) {
        setSendError(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
        return;
      }

      const optimisticId = `optimistic-user-${Date.now()}`;
      const optimisticMessage = {
        id: optimisticId,
        role: 'USER',
        content: trimmed,
        createdAt: new Date().toISOString(),
        optimistic: true,
      };

      setIsSending(true);
      setSendError('');
      setFailedMessageText('');
      setInputText('');
      setMessages((prev) => [...prev, optimisticMessage]);
      scrollToBottom();

      try {
        const token = await getToken();
        const result = await apiRequest('/chat', {
          token,
          method: 'POST',
          body: { content: trimmed },
        });

        setMessages((prev) => {
          const withoutOptimistic = prev.filter((item) => item.id !== optimisticId);
          return [
            ...withoutOptimistic,
            ...(result?.userMessage ? [result.userMessage] : []),
            ...(result?.assistantMessage ? [result.assistantMessage] : []),
          ];
        });

        if (result?.contextSummary) {
          setContextSummary(result.contextSummary);
        }
        setQuickReplies(Array.isArray(result?.quickReplies) ? result.quickReplies.slice(0, 3) : []);
        setActionLinks(Array.isArray(result?.actionLinks) ? result.actionLinks.slice(0, 2) : []);
        scrollToBottom();
      } catch (requestError) {
        const msg =
          requestError?.message
          || 'AI Career Guide is temporarily busy. Please try again.';
        setMessages((prev) => prev.filter((item) => item.id !== optimisticId));
        setInputText(trimmed);
        setSendError(msg);
        setFailedMessageText(trimmed);
      } finally {
        setIsSending(false);
      }
    },
    [getToken, isSending, scrollToBottom],
  );

  function handleComposerSubmit(event) {
    event.preventDefault();
    sendMessage(inputText);
  }

  async function handleClearHistory() {
    if (clearingChat) return;
    setClearingChat(true);
    try {
      const token = await getToken();
      await apiRequest('/chat', {
        token,
        method: 'DELETE',
      });
      setMessages([]);
      setQuickReplies([]);
      setActionLinks([]);
      setSendError('');
      setFailedMessageText('');
      setClearModalOpen(false);
      toast.success('AI Career Guide history cleared.');
    } catch (requestError) {
      toast.error(requestError?.message || 'Could not clear chat history.');
    } finally {
      setClearingChat(false);
    }
  }

  function openNewMemoryDrawer() {
    setEditingMemory(null);
    setMemoryForm({ category: 'goal', title: '', content: '' });
    setMemoryFormError('');
    setMemoryDrawerOpen(true);
  }

  function openEditMemoryDrawer(entry) {
    setEditingMemory(entry);
    setMemoryForm({
      category: entry.category || 'note',
      title: entry.title || '',
      content: entry.content || '',
    });
    setMemoryFormError('');
    setMemoryDrawerOpen(true);
  }

  async function handleSaveMemory(event) {
    event.preventDefault();
    if (savingMemory) return;
    setSavingMemory(true);
    setMemoryFormError('');
    try {
      const token = await getToken();
      const payload = {
        category: memoryForm.category,
        title: memoryForm.title.trim(),
        content: memoryForm.content.trim(),
      };
      if (editingMemory) {
        const res = await apiRequest(`/coach/memory/${encodeURIComponent(editingMemory.id)}`, {
          token,
          method: 'PATCH',
          body: payload,
        });
        setMemories((prev) => prev.map((mItem) => (mItem.id === editingMemory.id ? res.item : mItem)));
        toast.success('Mentor note updated.');
      } else {
        const res = await apiRequest('/coach/memory', {
          token,
          method: 'POST',
          body: payload,
        });
        setMemories((prev) => [res.item, ...prev]);
        toast.success('Note added to your AI Career Guide context.');
      }
      setMemoryDrawerOpen(false);
    } catch (requestError) {
      setMemoryFormError(requestError?.message || 'Could not save note.');
    } finally {
      setSavingMemory(false);
    }
  }

  async function handleToggleExclude(entry) {
    if (togglingId) return;
    setTogglingId(entry.id);
    try {
      const token = await getToken();
      const nextExcluded = !entry.isExcluded;
      const res = await apiRequest(`/coach/memory/${encodeURIComponent(entry.id)}`, {
        token,
        method: 'PATCH',
        body: { isExcluded: nextExcluded },
      });
      setMemories((prev) => prev.map((item) => (item.id === entry.id ? res.item : item)));
      toast.success(
        nextExcluded
          ? 'Note hidden from AI Career Guide prompts.'
          : 'Note included in AI Career Guide prompts.',
      );
    } catch (requestError) {
      toast.error(requestError?.message || 'Could not update note visibility.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDeleteMemory(memoryId) {
    try {
      const token = await getToken();
      await apiRequest(`/coach/memory/${encodeURIComponent(memoryId)}`, {
        token,
        method: 'DELETE',
      });
      setMemories((prev) => prev.filter((item) => item.id !== memoryId));
      setConfirmDeleteId(null);
      toast.success('Mentor note deleted.');
    } catch (requestError) {
      toast.error(requestError?.message || 'Could not delete note.');
    }
  }

  const liveRoleTitle =
    contextSummary?.targetRole
    || careerState?.targetRole?.title
    || careerState?.activeGoal?.roleTitle
    || 'No target role yet';

  const liveReadiness = useMemo(() => {
    if (Number.isFinite(Number(contextSummary?.readinessScore)) && contextSummary?.readinessScore !== null) {
      return Math.round(Number(contextSummary.readinessScore));
    }
    const csScore = careerState?.readinessScore ?? careerState?.skillGapSummary?.readinessScore;
    return Number.isFinite(Number(csScore)) ? Math.round(Number(csScore)) : null;
  }, [contextSummary?.readinessScore, careerState]);

  const liveGapCount = Number.isFinite(Number(contextSummary?.skillGapCount))
    ? Number(contextSummary.skillGapCount)
    : Number(careerState?.skillGapSummary?.totalGapCount ?? 0);

  const liveVerifiedProofs = Number.isFinite(Number(contextSummary?.verifiedProofsCount))
    ? Number(contextSummary.verifiedProofsCount)
    : Number(careerState?.verifiedEvidenceCount ?? 0);

  const lastAssistantIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const role = String(messages[i]?.role || '').toUpperCase();
      if (role === 'ASSISTANT' || role === 'COACH') return i;
    }
    return -1;
  }, [messages]);

  if (loading) {
    return <CoachSkeleton />;
  }

  const activeMemories = memories.filter((item) => !item.isExcluded);
  const excludedMemories = memories.filter((item) => item.isExcluded);

  return (
    <m.div
      variants={STAGGER_CONTAINER}
      initial="initial"
      animate="animate"
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Header */}
      <m.header
        variants={STAGGER_ITEM}
        className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-1">
          <p className="m-0 text-xs font-semibold text-[var(--color-primary)]">
            TalentBridge Mentor · Simple, Practical Career Guidance
          </p>
          <h1 className="m-0 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            AI Career Guide
          </h1>
          <p className="m-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Personalised mentor synced with your live TalentBridge profile
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={() => setClearModalOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--danger)]/40 hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Chat</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={openNewMemoryDrawer}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Mentor Note</span>
          </button>
        </div>
      </m.header>

      {/* Live Profile Synced Pill Strip */}
      <m.section
        variants={STAGGER_ITEM}
        aria-label="Live profile context strip"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/35 bg-[var(--success)]/10 px-2.5 py-0.5 font-semibold text-[var(--success)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
            <span>Live Profile Synced</span>
          </span>
          <span className="font-semibold text-[var(--text-primary)]">{liveRoleTitle}</span>
          <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[var(--text-secondary)]">
            Readiness <strong className="text-[var(--text-primary)]">{formatScorePercent(liveReadiness)}</strong>
          </span>
          <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">{liveGapCount}</strong> {liveGapCount === 1 ? 'Skill Gap' : 'Skill Gaps'}
          </span>
          <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">{liveVerifiedProofs}</strong> Verified {liveVerifiedProofs === 1 ? 'Proof' : 'Proofs'}
          </span>
          {Number.isFinite(Number(contextSummary?.latestInterviewScore)) ? (
            <>
              <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                Last Interview <strong className="text-[var(--text-primary)]">{contextSummary.latestInterviewScore}/100</strong>
              </span>
            </>
          ) : null}
        </div>

        <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
          {activeMemories.length} active {activeMemories.length === 1 ? 'note' : 'notes'}
        </span>
      </m.section>

      <InlineError message={loadError} onRetry={() => loadChatData()} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Main Conversation Area */}
        <m.section
          variants={STAGGER_ITEM}
          aria-label="AI Career Guide conversation"
          className="lg:col-span-8 min-w-0 flex flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                  Career Guide Chat
                </h2>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-secondary)]">
                  Grounded in your skills, roadmap, proofs, and interview history.
                </p>
              </div>
            </div>

            {messages.length > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">
                {messages.length} {messages.length === 1 ? 'message' : 'messages'}
              </span>
            ) : null}
          </div>

          {/* Messages Stream */}
          <div
            data-testid="career-guide-messages"
            className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 min-h-[340px] max-h-[580px]"
          >
            {messages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-6 text-center space-y-4">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]">
                  <MessageSquareText className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <p className="m-0 text-base font-bold text-[var(--text-primary)]">
                    Namaste! Ask your AI Career Guide anything about your career path
                  </p>
                  <p className="mx-auto m-0 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                    Get clear, practical guidance in simple English — synced directly with your readiness score, missing skills, projects, and interview prep.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-left">
                  {STARTER_CHIPS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      disabled={isSending}
                      className="group flex items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] disabled:opacity-50"
                    >
                      <span>{prompt}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-primary)]"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg, msgIdx) => {
                  const normalizedRole = String(msg?.role || '').toUpperCase();
                  const isUser = normalizedRole === 'USER';
                  const isLatestAssistant = !isUser && !isSending && msgIdx === lastAssistantIndex;

                  return (
                    <article
                      key={msg.id || `${normalizedRole}-${msgIdx}`}
                      className={`rounded-xl border p-4 ${
                        isUser
                          ? 'ml-auto max-w-[85%] border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                          : 'mr-auto max-w-[96%] border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
                        <span
                          className={`text-[11px] font-semibold ${
                            isUser
                              ? 'text-[var(--color-primary-fg)]/90'
                              : 'text-[var(--color-primary)]'
                          }`}
                        >
                          {isUser ? 'You' : 'AI Career Guide'}
                        </span>
                        {msg.createdAt ? (
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              isUser
                                ? 'text-[var(--color-primary-fg)]/80'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {formatShortDate(msg.createdAt)}
                          </span>
                        ) : null}
                      </div>

                      {isUser ? (
                        <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-primary-fg)]">
                          {msg.content}
                        </p>
                      ) : (
                        <MarkdownRenderer content={msg.content} />
                      )}

                      {/* Below ONLY the latest ASSISTANT message: Quick-Reply Chips + Action Deep-Links */}
                      {isLatestAssistant && (quickReplies.length > 0 || actionLinks.length > 0) ? (
                        <div className="mt-4 space-y-3 border-t border-[var(--border-color)] pt-3">
                          {quickReplies.length > 0 ? (
                            <div className="space-y-1.5">
                              <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                                Ask Next
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {quickReplies.slice(0, 3).map((chip) => (
                                  <button
                                    key={chip}
                                    type="button"
                                    disabled={isSending}
                                    onClick={() => sendMessage(chip)}
                                    className="rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] disabled:opacity-50"
                                  >
                                    {chip}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          {actionLinks.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {actionLinks.slice(0, 2).map((action, idx) => (
                                <Link
                                  key={`${action.to}-${idx}`}
                                  to={action.to}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-active-nav)]"
                                >
                                  <span>{action.label}</span>
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}

                {/* Optimistic Thinking Indicator */}
                {isSending ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mr-auto max-w-[85%] rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
                  >
                    <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--text-secondary)]">
                      <span className="inline-flex h-2 w-2 rounded-full bg-[var(--color-primary)] animate-pulse" aria-hidden="true" />
                      <span>AI Career Guide is thinking…</span>
                    </div>
                  </div>
                ) : null}
              </>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleComposerSubmit}
            className="border-t border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
          >
            {sendError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs text-[var(--danger)]"
              >
                <span className="font-medium">{sendError}</span>
                {failedMessageText ? (
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => sendMessage(failedMessageText)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--danger)]/40 bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="flex items-end gap-2">
              <label htmlFor="career-guide-input" className="sr-only">
                Ask your AI Career Guide
              </label>
              <textarea
                ref={composerRef}
                id="career-guide-input"
                rows={1}
                maxLength={MAX_MESSAGE_LENGTH}
                value={inputText}
                disabled={isSending}
                onChange={(event) => {
                  setInputText(event.target.value);
                  if (sendError) setSendError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    if (inputText.trim().length > 0 && !isSending) {
                      sendMessage(inputText);
                    }
                  }
                }}
                placeholder="Ask about your readiness score, study plan, next project, resume, or interview prep…"
                className={`flex-1 resize-none overflow-y-auto leading-relaxed disabled:opacity-60 ${INPUT_CLASS}`}
                style={{ minHeight: '44px', maxHeight: '140px' }}
              />
              <button
                type="submit"
                disabled={isSending || inputText.trim().length === 0}
                className="inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isSending ? 'Sending…' : 'Send'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <ShieldAlert className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                <span>Enter to send · Shift+Enter for new line · Career &amp; workplace topics only</span>
              </span>
              <span className="font-mono tabular-nums">
                {inputText.length}/{MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </form>
        </m.section>

        {/* Right: User-Controlled Mentor Notes (Coach Memory) */}
        <m.aside
          variants={STAGGER_ITEM}
          className="lg:col-span-4 min-w-0 self-start rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-start justify-between gap-2 border-b border-[var(--border-color)] pb-3.5">
            <div>
              <div className="flex items-center gap-1.5">
                <Brain className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                  Mentor Notes
                </h2>
              </div>
              <p className="mb-0 mt-0.5 text-xs text-[var(--text-secondary)]">
                Save your study hours, exam dates, or target companies so your guide remembers them.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewMemoryDrawer}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
            >
              + Add
            </button>
          </div>

          {memories.length > 0 ? (
            <ul className="m-0 list-none space-y-2.5 p-0">
              {memories.map((entry) => (
                <li
                  key={entry.id}
                  className={`rounded-xl border p-3.5 transition ${
                    entry.isExcluded
                      ? 'border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] opacity-70'
                      : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                        {COACH_MEMORY_CATEGORY_LABELS[entry.category] || entry.category}
                      </span>
                      <h3 className="mb-0 mt-1 text-xs font-semibold text-[var(--text-primary)]">
                        {entry.title}
                      </h3>
                    </div>
                    <StatusBadge
                      status={entry.isExcluded ? 'upcoming' : 'verified'}
                      label={entry.isExcluded ? 'Hidden' : 'Active'}
                    />
                  </div>

                  <p className="mb-0 mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {entry.content}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2">
                    <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                      {formatShortDate(entry.updatedAt || entry.createdAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={togglingId === entry.id}
                        onClick={() => handleToggleExclude(entry)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        title={entry.isExcluded ? 'Include in AI Career Guide context' : 'Hide from AI Career Guide context'}
                      >
                        {entry.isExcluded ? (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" /> Include
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" /> Hide
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditMemoryDrawer(entry)}
                        aria-label={`Edit ${entry.title}`}
                        className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {confirmDeleteId === entry.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(entry.id)}
                          className="rounded-md bg-[var(--danger)] px-2 py-1 text-[11px] font-semibold text-[var(--color-primary-fg)] transition-opacity hover:opacity-90"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          aria-label={`Delete ${entry.title}`}
                          className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 text-center">
              <p className="m-0 text-xs font-semibold text-[var(--text-primary)]">
                No mentor notes saved yet
              </p>
              <p className="mb-0 mt-1 text-[11px] text-[var(--text-secondary)]">
                Add your daily study hours, campus placement dates, or preferred tech stack for sharper guidance.
              </p>
            </div>
          )}

          {excludedMemories.length > 0 ? (
            <p className="m-0 text-[11px] text-[var(--text-muted)]">
              {excludedMemories.length} hidden {excludedMemories.length === 1 ? 'note is' : 'notes are'} excluded from prompts.
            </p>
          ) : null}
        </m.aside>
      </div>

      {/* Confirm Clear History Modal */}
      {clearModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C17]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-career-guide-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-lg">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 id="clear-career-guide-title" className="m-0 text-base font-bold text-[var(--text-primary)]">
                  Clear Chat History
                </h2>
                <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Clear your AI Career Guide history? This cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingChat}
                onClick={handleClearHistory}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[var(--danger)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {clearingChat ? 'Clearing…' : 'Clear History'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Add / Edit Mentor Note Drawer */}
      <ResponsiveDrawer
        open={memoryDrawerOpen}
        onClose={() => setMemoryDrawerOpen(false)}
        kicker="Personalised Context"
        title={editingMemory ? 'Edit Mentor Note' : 'Add Mentor Note'}
        description="Notes added here stay synced with your AI Career Guide until you hide or delete them."
      >
        <form onSubmit={handleSaveMemory} className="space-y-4">
          <InlineError message={memoryFormError} />

          <label className="flex flex-col gap-1.5" htmlFor="memoryCategory">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Category</span>
            <select
              id="memoryCategory"
              value={memoryForm.category}
              onChange={(event) => setMemoryForm((prev) => ({ ...prev, category: event.target.value }))}
              className={INPUT_CLASS}
            >
              {COACH_MEMORY_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5" htmlFor="memoryTitle">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Short title</span>
            <input
              id="memoryTitle"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={memoryForm.title}
              onChange={(event) => setMemoryForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="e.g., Campus placement timeline, Daily study hours, Preferred stack"
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1.5" htmlFor="memoryContent">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Details</span>
            <textarea
              id="memoryContent"
              rows={4}
              required
              minLength={3}
              maxLength={1000}
              value={memoryForm.content}
              onChange={(event) => setMemoryForm((prev) => ({ ...prev, content: event.target.value }))}
              placeholder="Share the detail you want your AI Career Guide to remember…"
              className={INPUT_CLASS}
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMemoryDrawerOpen(false)}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingMemory || memoryForm.title.trim().length < 2 || memoryForm.content.trim().length < 3}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {savingMemory ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              <span>{editingMemory ? 'Save Changes' : 'Add Note'}</span>
            </button>
          </div>
        </form>
      </ResponsiveDrawer>
    </m.div>
  );
}
