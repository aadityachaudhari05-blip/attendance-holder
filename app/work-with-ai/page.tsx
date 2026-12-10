"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { supabase } from "@/lib/supabase";

type HoldySpeedMode = "fast" | "balanced" | "deep";

interface Message {
  role: "user" | "assistant";
  content: string;
  feedback?: boolean;
}

interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  created_at: string;
  updated_at: string;
}

interface PendingAction {
  pendingActionId: string;
  action: string;
  args: Record<string, unknown>;
}

interface HoldyAccessState {
  status?: string;
  allowed?: boolean;
  remaining_seconds?: number;
  cooldown_until?: string;
  trial_expires_at?: string;
  premium_expires_at?: string;
}

function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export default function WorkWithAIPage() {
  const [input, setInput] = useState("");
  const [speedMode, setSpeedMode] = useState<HoldySpeedMode>("fast");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [openingConversation, setOpeningConversation] = useState(false);
  const [deletingConversationId, setDeletingConversationId] = useState<string | null>(null);
  const [chatWarning, setChatWarning] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [confirmingAction, setConfirmingAction] = useState(false);
  const [holdyAccess, setHoldyAccess] = useState<HoldyAccessState>({ status: "starting" });
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(0);

  useEffect(() => {
    setClockNow(Date.now());
    const clockInterval = window.setInterval(() => {
      setClockNow(Date.now());
    }, 1000);

    return () => window.clearInterval(clockInterval);
  }, []);
  const sessionIdRef = useRef<string | null>(null);
const [feedbackState, setFeedbackState] = useState<{
  stage: "idle" | "collect_details" | "confirm" | "ready_to_send";
  category: string;
  details: string;
  summary: string;
}>({
  stage: "idle",
  category: "none",
  details: "",
  summary: "",
});
  async function getAuthHeaders() {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error || !session?.access_token) {
      throw new Error("Please log in again to use Holdy AI.");
    }

    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    };
  }

  const [sendingFeedback, setSendingFeedback] = useState(false);

  async function sendFeedbackByEmail() {
    if (
      sendingFeedback ||
      !["confirm", "ready_to_send"].includes(feedbackState.stage)
    ) return;

    setSendingFeedback(true);
    setChatWarning(null);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/feedback/send", {
        method: "POST",
        headers,
        body: JSON.stringify({
          category: feedbackState.category,
          details: feedbackState.summary || feedbackState.details,
        }),
      });

      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "Could not forward your feedback.");
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: "Your feedback has been successfully forwarded to the developer. Thank you!",
          feedback: true,
        },
      ]);

      setFeedbackState({
        stage: "idle",
        category: "none",
        details: "",
        summary: "",
      });
    } catch (error) {
      setChatWarning(
        error instanceof Error
          ? error.message
          : "Could not forward your feedback. Please try again."
      );
    } finally {
      setSendingFeedback(false);
    }
  }
  async function confirmPendingAction() {
    if (!pendingAction || confirmingAction) return;

    setConfirmingAction(true);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/ai/confirm-action", {
        method: "POST",
        headers,
        body: JSON.stringify({
          pendingActionId: pendingAction.pendingActionId,
          sessionId: sessionIdRef.current,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "The action could not be completed.");
      }

      let successMessage = "✅ The confirmed action was completed successfully.";
      const result = data.result ?? {};

      if (pendingAction.action === "add_employees") {
        successMessage =
          typeof result.message === "string"
            ? `✅ ${result.message}`
            : "✅ Employee additions have been processed.";
      }

      if (pendingAction.action === "remove_employees") {
        successMessage =
          typeof result.message === "string"
            ? `✅ ${result.message}`
            : "✅ The requested employee archival was processed.";
      }

      if (pendingAction.action === "sync_google_sheets") {
        successMessage =
          typeof result.message === "string"
            ? `✅ ${result.message}`
            : "✅ Google Sheets synchronisation completed.";

        if (typeof result.spreadsheetUrl === "string") {
          successMessage += `\n\nSpreadsheet: ${result.spreadsheetUrl}`;
        }
      }

      if (pendingAction.action === "request_attendance_export") {
        const format = result.format;

        if (format !== "xlsx" && format !== "csv") {
          throw new Error("The export format returned by Holdy is invalid.");
        }

        const exportResponse = await fetch("/api/ai/export-attendance", {
          method: "POST",
          headers,
          body: JSON.stringify({ format, sessionId: sessionIdRef.current }),
        });

        if (!exportResponse.ok) {
          const exportData = await exportResponse.json().catch(() => ({}));
          throw new Error(exportData.error || "Could not export attendance.");
        }

        const fileBlob = await exportResponse.blob();
        const disposition = exportResponse.headers.get("Content-Disposition");
        const filenameMatch = disposition?.match(/filename="([^"]+)"/);
        const filename =
          filenameMatch?.[1] ||
          (format === "xlsx" ? "attendance.xlsx" : "attendance.csv");

        const downloadUrl = URL.createObjectURL(fileBlob);
        const downloadLink = document.createElement("a");
        downloadLink.href = downloadUrl;
        downloadLink.download = filename;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        URL.revokeObjectURL(downloadUrl);

        successMessage = `✅ Your attendance file (${filename}) has been downloaded.`;
      }

      setMessages((current) => {
        const updated = [...current];
        const last = updated[updated.length - 1];

        if (last?.role === "assistant") {
          updated[updated.length - 1] = {
            ...last,
            content: `${last.content}\n\n${successMessage}`.trim(),
          };
        } else {
          updated.push({ role: "assistant", content: successMessage });
        }

        return updated;
      });

      setPendingAction(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The action failed.";

      setChatWarning(message);
    } finally {
      setConfirmingAction(false);
    }
  }

  async function cancelPendingAction() {
    if (!pendingAction || confirmingAction) return;

    setConfirmingAction(true);
    setChatWarning(null);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/ai/cancel-action", {
        method: "POST",
        headers,
        body: JSON.stringify({
          pendingActionId: pendingAction.pendingActionId,
          sessionId: sessionIdRef.current,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "The proposal could not be cancelled.");
      }

      setPendingAction(null);
      setMessages((current) => {
        const updated = [...current];
        const last = updated[updated.length - 1];

        if (last?.role === "assistant") {
          updated[updated.length - 1] = {
            ...last,
            content: `${last.content}\n\n↩️ Action cancelled. Nothing was changed.`.trim(),
          };
        }

        return updated;
      });
    } catch (error) {
      setChatWarning(
        error instanceof Error
          ? error.message
          : "The proposal could not be cancelled.",
      );
    } finally {
      setConfirmingAction(false);
    }
  }

  async function loadConversations() {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/ai/conversations", { headers });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not load chat history.");
      }

      setConversations(data.conversations ?? []);
    } catch (error) {
      console.error("Chat history error:", error);
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    loadConversations();
  }, []);

  // Holdy Premium: account-wide server timer.
  useEffect(() => {
    let mounted = true;
    let heartbeatTimer: number | null = null;
    let cooldownTimer: number | null = null;
    let transition = Promise.resolve();
    let startingSession: Promise<void> | null = null;

    async function accessRequest(
      action: "begin" | "heartbeat" | "pause",
      sessionId: string,
      keepalive = false,
    ) {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/ai/access", {
        method: "POST",
        headers,
        body: JSON.stringify({ action, sessionId }),
        keepalive,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not update Holdy access.");
      }

      return data.entitlement as HoldyAccessState;
    }

    function stopHeartbeat() {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    }

    function scheduleCooldownRestart(entitlement: HoldyAccessState) {
      if (cooldownTimer !== null) {
        window.clearTimeout(cooldownTimer);
        cooldownTimer = null;
      }

      if (
        entitlement.status !== "cooldown" ||
        !entitlement.cooldown_until
      ) {
        return;
      }

      const delay = Math.max(
        1000,
        new Date(entitlement.cooldown_until).getTime() - Date.now() + 1000,
      );

      cooldownTimer = window.setTimeout(() => {
        cooldownTimer = null;

        if (!mounted) return;

        if (document.visibilityState === "visible") {
          void startSession();
        }
      }, delay);
    }

    async function pauseSession(keepalive = false) {
      // Wait for an in-progress begin request before pausing.
      if (startingSession) {
        await startingSession;
      }

      stopHeartbeat();

      const sessionId = sessionIdRef.current;
      sessionIdRef.current = null;

      if (!sessionId) return;

      try {
        const entitlement = await accessRequest("pause", sessionId, keepalive);
        if (mounted) {
          setHoldyAccess(entitlement);
          if (typeof entitlement.remaining_seconds === "number") {
            setRemainingSeconds(entitlement.remaining_seconds);
          }
        }
      } catch (error) {
        console.warn("Could not pause Holdy timer:", error);
      }
    }

    async function startSessionInternal() {
      if (!mounted || document.visibilityState !== "visible") return;

      stopHeartbeat();

      const sessionId = crypto.randomUUID();
      sessionIdRef.current = sessionId;

      try {
        const entitlement = await accessRequest("begin", sessionId);

        if (!mounted || sessionIdRef.current !== sessionId) return;

        setHoldyAccess(entitlement);

        if (typeof entitlement.remaining_seconds === "number") {
          setRemainingSeconds(entitlement.remaining_seconds);
        }

        if (entitlement.status !== "trial" && entitlement.status !== "premium") {
          sessionIdRef.current = null;
          scheduleCooldownRestart(entitlement);
          return;
        }

        heartbeatTimer = window.setInterval(async () => {
          if (!mounted || sessionIdRef.current !== sessionId) return;

          try {
            const updated = await accessRequest("heartbeat", sessionId);

            if (!mounted || sessionIdRef.current !== sessionId) return;

            setHoldyAccess(updated);

            if (typeof updated.remaining_seconds === "number") {
              setRemainingSeconds(updated.remaining_seconds);
            }

            if (
              updated.status !== "trial" &&
              updated.status !== "premium"
            ) {
              stopHeartbeat();
              sessionIdRef.current = null;
              scheduleCooldownRestart(updated);
            }
          } catch (error) {
            console.warn("Holdy heartbeat failed:", error);
          }
        }, 15000);
      } catch (error) {
        if (sessionIdRef.current === sessionId) {
          sessionIdRef.current = null;
        }
        console.error("Could not start Holdy timer:", error);
        if (mounted) {
          setHoldyAccess({ status: "error" });
        }
      }
    }

    async function startSession() {
      // Prevent simultaneous starts from cooldown and tab visibility.
      if (startingSession) {
        await startingSession;
        return;
      }

      // Keep the existing session instead of replacing it.
      if (sessionIdRef.current) return;

      const pendingStart = startSessionInternal();
      startingSession = pendingStart;

      try {
        await pendingStart;
      } finally {
        if (startingSession === pendingStart) {
          startingSession = null;
        }
      }
    }

    function handleVisibilityChange() {
      transition = transition.then(async () => {
        if (document.visibilityState === "hidden") {
          await pauseSession();
        } else {
          await startSession();
        }
      });
    }

    function handlePageHide() {
      void pauseSession(true);
    }

    void startSession();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      mounted = false;
      stopHeartbeat();

      if (cooldownTimer !== null) {
        window.clearTimeout(cooldownTimer);
        cooldownTimer = null;
      }

      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);

      const sessionId = sessionIdRef.current;
      sessionIdRef.current = null;

      if (sessionId) {
        void getAuthHeaders()
          .then((headers) =>
            fetch("/api/ai/access", {
              method: "POST",
              headers,
              body: JSON.stringify({ action: "pause", sessionId }),
              keepalive: true,
            }),
          )
          .catch((error) =>
            console.warn("Could not pause Holdy timer on exit:", error),
          );
      }
    };
  }, []);

  function startNewChat() {
    if (sending || openingConversation) return;

    setMessages([]);
    setChatWarning(null);
    setInput("");
    setActiveConversationId(null);
  }

  async function openConversation(id: string) {
    if (sending || openingConversation) return;

    setOpeningConversation(true);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`/api/ai/conversations/${id}`, {
        headers,
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not open this conversation.");
      }

      setMessages(data.conversation.messages ?? []);
      setChatWarning(null);
      setActiveConversationId(data.conversation.id);
      setInput("");
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Could not open this conversation."
      );
    } finally {
      setOpeningConversation(false);
    }
  }

  async function deleteConversation(id: string) {
    if (sending || openingConversation || deletingConversationId) return;

    if (!window.confirm("Delete this chat permanently?")) return;

    setDeletingConversationId(id);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`/api/ai/conversations/${id}`, {
        method: "DELETE",
        headers,
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not delete this chat.");
      }

      setConversations((current) =>
        current.filter((conversation) => conversation.id !== id)
      );

      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
        setInput("");
        setChatWarning(null);
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "Could not delete this chat.");
    } finally {
      setDeletingConversationId(null);
    }
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = input.trim();

    if ((!text && !selectedImage) || sending || openingConversation || pendingAction) return;

    let messageText = text || (selectedImage ? "Please analyse the attached image." : "");

    const updatedMessages: Message[] = [
      ...messages,
      { role: "user", content: messageText },
    ];

    setMessages([
      ...updatedMessages,
      { role: "assistant", content: "" },
    ]);
    setChatWarning(null);
    setInput("");
    setSending(true);

    let answer = "";

    try {
      const headers = await getAuthHeaders();

// Let Cloudflare AI detect and manage feedback conversations.
// Images are deliberately excluded.
if (!selectedImage && messageText.trim()) {
  try {
    const feedbackResponse = await fetch("/api/ai/feedback-detection", {
      method: "POST",
      headers,
      body: JSON.stringify({
        message: messageText,
        state: feedbackState,
      }),
    });

    if (feedbackResponse.ok) {
      const feedback = await feedbackResponse.json();

      if (feedback.handled === true) {
        setFeedbackState({
          stage: feedback.stage,
          category: feedback.category,
          details: feedback.details,
          summary: feedback.summary,
        });

        setMessages((current) => [
          ...current.filter((message) => message.content !== ""),
          {
            role: "user",
            content: messageText,
            feedback: true,
          },
          {
            role: "assistant",
            content: feedback.reply,
            feedback: true,
          },
        ]);

        return;
      }
    }
  } catch (feedbackError) {
    console.warn("Feedback detection unavailable:", feedbackError);
  }
}

if (
  !sessionIdRef.current ||
  !["trial", "premium"].includes(holdyAccess.status || "")
) {
  throw new Error("Holdy AI is locked or your session has expired. Check your Premium status.");
}

let imageDataUrl: string | null = null;

      if (selectedImage) {
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();

          reader.onload = () => {
            if (typeof reader.result === "string") {
              resolve(reader.result);
            } else {
              reject(new Error("Could not read the attached image."));
            }
          };

          reader.onerror = () => reject(new Error("Could not read the attached image."));
          reader.readAsDataURL(selectedImage);
        });
      }

      const recentMessages = [
        ...messages.filter((message) => !message.feedback),
        { role: "user" as const, content: messageText },
      ].slice(-20);

      const firstUserIndex = recentMessages.findIndex(
        (message) => message.role === "user"
      );

      const chatMessages =
        firstUserIndex >= 0
          ? recentMessages.slice(firstUserIndex)
          : recentMessages;

      setMessages([
        ...messages,
        { role: "user", content: messageText },
        { role: "assistant", content: "" },
      ]);

      const attendanceQuestion =
  !imageDataUrl &&
  /\b(attendance|present|absent|late|check[\s-]?in|arrival time|who came|who is missing|attendance rate|attendance percentage|attendance report|attendance history|attendance trends|attendance summary|daily attendance|weekly attendance|monthly attendance|names of.*employees|employees.*names|list.*employees|employee (list|register)|staff list)\b/i.test(messageText);

const response = await fetch(
  attendanceQuestion ? "/api/ai/attendance" : "/api/ai/chat",
  {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: chatMessages,
          conversationId: activeConversationId,
          image: imageDataUrl,
          sessionId: sessionIdRef.current,
          speedMode,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Holdy AI could not respond.");
      }

      if (!response.body) {
        throw new Error("Streaming is not supported by this connection.");
      }

      setSelectedImage(null);
      if (imageInputRef.current) imageInputRef.current.value = "";

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;

      async function processLine(line: string) {
        if (!line.trim()) return;

        const event = JSON.parse(line);

        if (
          event.type === "confirmation" &&
          typeof event.pendingActionId === "string" &&
          typeof event.action === "string" &&
          event.args &&
          typeof event.args === "object" &&
          !Array.isArray(event.args)
        ) {
          setPendingAction({
            pendingActionId: event.pendingActionId,
            action: event.action,
            args: event.args as Record<string, unknown>,
          });
        }

        if (event.type === "chunk" && typeof event.text === "string") {
          answer += event.text;

          setMessages((current) => {
            const updated = [...current];
            const last = updated[updated.length - 1];

            if (last?.role === "assistant") {
              updated[updated.length - 1] = {
                ...last,
                content: answer,
              };
            }

            return updated;
          });
        }

        if (event.type === "export") {
          if (event.format !== "xlsx" && event.format !== "csv") {
            throw new Error("Holdy requested an unsupported export format.");
          }

          const exportHeaders = await getAuthHeaders();
          const exportResponse = await fetch("/api/ai/export-attendance", {
            method: "POST",
            headers: exportHeaders,
            body: JSON.stringify({ format: event.format, sessionId: sessionIdRef.current }),
          });

          if (!exportResponse.ok) {
            const data = await exportResponse.json().catch(() => ({}));
            throw new Error(data.error || "Could not export attendance.");
          }

          const fileBlob = await exportResponse.blob();
          const disposition = exportResponse.headers.get("Content-Disposition");
          const filenameMatch = disposition?.match(/filename="([^"]+)"/);
          const filename =
            filenameMatch?.[1] ||
            (event.format === "xlsx" ? "attendance.xlsx" : "attendance.csv");

          const downloadUrl = URL.createObjectURL(fileBlob);
          const downloadLink = document.createElement("a");
          downloadLink.href = downloadUrl;
          downloadLink.download = filename;
          document.body.appendChild(downloadLink);
          downloadLink.click();
          downloadLink.remove();
          URL.revokeObjectURL(downloadUrl);

          answer += `\n\n✅ Your attendance file (${filename}) has been downloaded.`;

          setMessages((current) => {
            const updated = [...current];
            const last = updated[updated.length - 1];

            if (last?.role === "assistant") {
              updated[updated.length - 1] = {
                ...last,
                content: answer,
              };
            }

            return updated;
          });
        }

        if (event.type === "done") {
          completed = true;
          setActiveConversationId(event.conversationId ?? null);

          if (event.saved === false && typeof event.warning === "string") {
            setChatWarning(event.warning);
          }
        }

        if (event.type === "error") {
          throw new Error(event.error || "Holdy AI could not finish responding.");
        }
      }

      while (true) {
        const { value, done } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          await processLine(line);
        }
      }

      buffer += decoder.decode();

      if (buffer.trim()) {
        await processLine(buffer);
      }

      if (!completed) {
        throw new Error("The connection ended before Holdy AI finished.");
      }

      await loadConversations();
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.";

      setMessages((current) => {
        const updated = [...current];
        const last = updated[updated.length - 1];

        if (last?.role === "assistant") {
          updated[updated.length - 1] = {
            ...last,
            content: answer
              ? `${answer}\n\n${errorMessage}`
              : errorMessage,
          };
        }

        return updated;
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="flex min-h-screen bg-slate-950 text-white">
      {sidebarOpen && (
        <aside className="flex w-72 shrink-0 flex-col border-r border-slate-800 bg-slate-900/80 p-4">
          <div className="mb-6 flex items-center justify-between">
            <span className="text-lg font-bold text-purple-300">
              ✨ Holdy AI
            </span>

            <button
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close sidebar"
            >
              ✕
            </button>
          </div>

          <button
            onClick={startNewChat}
            disabled={sending || openingConversation}
            className="mb-6 rounded-xl border border-purple-400/40 bg-purple-500/10 px-4 py-3 text-left text-sm font-semibold text-purple-200 transition hover:bg-purple-500/20 disabled:opacity-40"
          >
            ＋ New Chat
          </button>

          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Recent Chats
          </h2>

          <div className="flex-1 space-y-2 overflow-y-auto">
            {loadingHistory ? (
              <p className="text-sm text-slate-500">Loading chats...</p>
            ) : conversations.length === 0 ? (
              <p className="text-sm text-slate-500">
                Your conversations will appear here.
              </p>
            ) : (
              conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={`group flex items-center gap-1 rounded-lg transition hover:bg-slate-800 ${
                    activeConversationId === conversation.id
                      ? "bg-slate-800"
                      : ""
                  }`}
                >
                  <button
                    onClick={() => openConversation(conversation.id)}
                    disabled={sending || openingConversation || deletingConversationId !== null}
                    className={`min-w-0 flex-1 truncate rounded-lg px-3 py-3 text-left text-sm disabled:opacity-40 ${
                      activeConversationId === conversation.id
                        ? "text-purple-200"
                        : "text-slate-300"
                    }`}
                    title={conversation.title}
                  >
                    {conversation.title}
                  </button>

                  <button
                    onClick={() => deleteConversation(conversation.id)}
                    disabled={deletingConversationId !== null || sending}
                    className="mr-2 rounded-lg px-2 py-2 text-slate-500 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                    title="Delete chat"
                    aria-label={`Delete ${conversation.title}`}
                  >
                    {deletingConversationId === conversation.id ? "…" : "🗑"}
                  </button>
                </div>
              ))
            )}
          </div>

          <a
            href="/dashboard"
            className="mt-4 border-t border-slate-800 pt-4 text-sm text-slate-400 hover:text-white"
          >
            ← Back to Dashboard
          </a>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col px-4 py-6 sm:px-8">
        <nav className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                ☰
              </button>
            )}

            <a
              href="/dashboard"
              className="text-sm text-slate-400 hover:text-white"
            >
              ← Dashboard
            </a>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-purple-300">
              ✨ Holdy AI
            </span>

            <span
              aria-live="polite"
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                holdyAccess.status === "premium"
                  ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                  : holdyAccess.status === "trial"
                    ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                    : holdyAccess.status === "cooldown"
                      ? "border-orange-400/30 bg-orange-400/10 text-orange-300"
                      : "border-slate-700 bg-slate-800 text-slate-300"
              }`}
            >
              {holdyAccess.status === "premium"
                ? "★ Premium"
                : holdyAccess.status === "trial"
                  ? `Trial · ${remainingSeconds !== null ? formatDuration(remainingSeconds) : "10:00"}`
                  : holdyAccess.status === "cooldown"
                    ? `Cooldown · ${
                        holdyAccess.cooldown_until
                          ? formatDuration(
                              Math.max(
                                0,
                                Math.ceil(
                                  (new Date(holdyAccess.cooldown_until).getTime() -
                                    clockNow) / 1000,
                                ),
                              ),
                            )
                          : "24 hours"
                      }`
                    : holdyAccess.status === "expired"
                      ? "Trial expired"
                      : holdyAccess.status === "not_started"
                        ? "Trial not started"
                        : holdyAccess.status === "error"
                          ? "Status unavailable"
                          : "Checking status…"}
            </span>
          </div>
        </nav>

        <section className="flex flex-1 flex-col items-center justify-center py-12">
          {messages.length === 0 ? (
            <div className="mb-10 max-w-2xl text-center">
              <div
                className={`holdy-core mx-auto mb-6 ${sending ? "is-thinking" : ""}`}
                role="img"
                aria-label="Holdy AI animated core"
              >
                <div className="holdy-core__aura" />
                <div className="holdy-core__ring holdy-core__ring--one" />
                <div className="holdy-core__ring holdy-core__ring--two" />
                <div className="holdy-core__orb" />
                <span className="holdy-core__spark holdy-core__spark--one" />
                <span className="holdy-core__spark holdy-core__spark--two" />
                <span className="holdy-core__spark holdy-core__spark--three" />
              </div>

              <h1 className="text-4xl font-black sm:text-5xl">
                Meet <span className="text-purple-300">Holdy AI</span>
              </h1>

              <p className="mt-4 text-slate-400">
                Your AI assistant for everyday questions, learning,
                languages, and managing Attendance Holder.
              </p>

              <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">
                {[
                  ["📐 Mathematics", "Help me solve a maths problem."],
                  ["🔬 Science", "Explain how photosynthesis works."],
                  ["🌍 Languages", "Can you speak French with me?"],
                  ["📊 Attendance", "Help me update my attendance spreadsheet."],
                ].map(([title, prompt]) => (
                  <button
                    key={title}
                    onClick={() => setInput(prompt)}
                    className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-left transition hover:border-purple-400/50 hover:bg-slate-800"
                  >
                    <span className="font-bold">{title}</span>
                    <p className="mt-1 text-sm text-slate-400">{prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mb-8 w-full max-w-3xl space-y-5">
              {messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${
                    message.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-5 py-4 text-sm leading-7 ${
                      message.role === "user"
                        ? "bg-purple-600 text-white"
                        : "border border-slate-800 bg-slate-900 text-slate-200"
                    }`}
                  >
                    {message.role === "assistant" ? (
                      <div className="[&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:font-semibold [&_p]:mb-3 [&_p:last-child]:mb-0 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:mb-1 [&_strong]:font-bold [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-purple-400 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-slate-800 [&_code]:px-1 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-slate-950 [&_pre]:p-3 [&_a]:text-purple-300 [&_a]:underline [&_table]:my-3 [&_table]:w-full [&_th]:border [&_th]:border-slate-700 [&_th]:p-2 [&_td]:border [&_td]:border-slate-700 [&_td]:p-2">
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                          {message.content}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      message.content
                    )}
                  </div>
                </div>
              ))}

              {["confirm", "ready_to_send"].includes(feedbackState.stage) && (
                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5">
                  <p className="font-bold text-emerald-200">
                    Your feedback is ready!
                  </p>
                  <p className="mt-2 text-sm text-slate-300">
                    {feedbackState.summary || feedbackState.details}
                  </p>
                  <button
                    type="button"
                    onClick={sendFeedbackByEmail}
                    disabled={sendingFeedback}
                    className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {sendingFeedback ? "Forwarding..." : "Yes, Forward to Developer"}
                  </button>
                  <p className="mt-3 text-xs text-slate-400">
                    Your feedback will only be emailed when you click the button.
                  </p>
                </div>
              )}

              {pendingAction && (
                <div className="rounded-2xl border border-purple-400/40 bg-purple-500/10 p-5">
                  <p className="mb-2 font-bold text-purple-200">
                    Holdy is waiting for your approval
                  </p>

                  <p className="mb-4 text-sm text-slate-300">
                    {pendingAction.action === "add_employees"
                      ? `Add these employees: ${
                          Array.isArray(pendingAction.args.names)
                            ? pendingAction.args.names.join(", ")
                            : "the recognised employee names"
                        }`
                      : pendingAction.action === "remove_employees"
                        ? `Archive these employees (their attendance history will be kept): ${
                            Array.isArray(pendingAction.args.names)
                              ? pendingAction.args.names.join(", ")
                              : "the requested employees"
                          }`
                        : pendingAction.action === "sync_google_sheets"
                          ? "Update the company's connected Google Spreadsheet with the latest attendance."
                        : pendingAction.action === "request_attendance_export"
                          ? `Prepare and download the attendance file in ${
                              pendingAction.args.format === "csv" ? "CSV" : "Excel"
                            } format.`
                          : "Complete the requested action."}
                  </p>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={confirmPendingAction}
                      disabled={confirmingAction}
                      className="rounded-lg bg-purple-600 px-5 py-2.5 text-sm font-bold text-white underline decoration-white/70 underline-offset-4 transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {confirmingAction ? "Processing..." : "Confirm"}
                    </button>

                    <button
                      type="button"
                      onClick={cancelPendingAction}
                      disabled={confirmingAction}
                      className="rounded-lg border border-slate-600 px-5 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {sending && (
                <div className="flex items-center gap-3 text-sm text-slate-400">
                  <span className="holdy-core holdy-core--mini is-thinking" aria-hidden="true">
                    <span className="holdy-core__aura" />
                    <span className="holdy-core__ring holdy-core__ring--one" />
                    <span className="holdy-core__ring holdy-core__ring--two" />
                    <span className="holdy-core__orb" />
                    <span className="holdy-core__spark holdy-core__spark--one" />
                    <span className="holdy-core__spark holdy-core__spark--two" />
                  </span>
                  <span>Holdy is thinking...</span>
                </div>
              )}

              {chatWarning && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                  ⚠️ {chatWarning}
                </p>
              )}
            </div>
          )}
        </section>

        <form
          onSubmit={sendMessage}
          className="sticky bottom-4 mx-auto mb-4 w-full max-w-3xl rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <label htmlFor="holdy-speed-mode" className="text-xs font-medium text-slate-400">
              Response speed
            </label>
            <select
              id="holdy-speed-mode"
              value={speedMode}
              onChange={(event) => setSpeedMode(event.target.value as HoldySpeedMode)}
              disabled={sending || openingConversation}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white outline-none focus:border-blue-500 disabled:opacity-50"
            >
              <option value="fast">⚡ Fast</option>
              <option value="balanced">⚖️ Balanced</option>
              <option value="deep">🧠 Deep</option>
            </select>
          </div>

          {selectedImage && (
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-800 p-2">
              <span className="text-xl">🖼️</span>
              <span className="min-w-0 flex-1 truncate text-sm text-slate-300">
                {selectedImage.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedImage(null);
                  if (imageInputRef.current) imageInputRef.current.value = "";
                }}
                className="rounded-lg px-3 py-1 text-slate-400 hover:bg-slate-700 hover:text-white"
                aria-label="Remove attachment"
              >
                ✕
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && file.size > 3 * 1024 * 1024) {
                  alert("Please choose an image smaller than 3 MB.");
                  event.target.value = "";
                  return;
                }
                setSelectedImage(file);
              }}
            />

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={sending || openingConversation}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 text-xl text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
              title="Attach an image to understand it or read an employee list"
              aria-label="Attach image"
            >
              ＋
            </button>

            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Message Holdy..."
              className="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm text-white outline-none placeholder:text-slate-500"
            />

            <button
              type="submit"
              disabled={(!input.trim() && !selectedImage) || sending || openingConversation}
              className="rounded-xl bg-purple-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </form>

        <p className="pb-2 text-center text-xs text-slate-600">
          Holdy AI can make mistakes. Check important information.
        </p>
      </div>
    </main>
  );
}
