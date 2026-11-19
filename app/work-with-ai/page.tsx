"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "@/lib/supabase";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  created_at: string;
  updated_at: string;
}

interface PendingAction {
  action: string;
  args: Record<string, unknown>;
}

export default function WorkWithAIPage() {
  const [input, setInput] = useState("");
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

  async function confirmPendingAction() {
    if (!pendingAction || confirmingAction) return;

    setConfirmingAction(true);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/ai/confirm-action", {
        method: "POST",
        headers,
        body: JSON.stringify(pendingAction),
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
          body: JSON.stringify({ format }),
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

  function cancelPendingAction() {
    if (confirmingAction) return;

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

    let messageText = text;

    const updatedMessages: Message[] = [
      ...messages,
      { role: "user", content: text || "Please identify the employee names in my attached image." },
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

      if (selectedImage) {
        const formData = new FormData();
        formData.append("names", "");
        formData.append("image", selectedImage);

        const extractionResponse = await fetch("/api/ai/extract-employees", {
          method: "POST",
          headers: { Authorization: headers.Authorization },
          body: formData,
        });

        const extractionData = await extractionResponse.json();

        if (!extractionResponse.ok) {
          throw new Error(extractionData.error || "Could not read the attached image.");
        }

        const names = Array.isArray(extractionData.names)
          ? extractionData.names.filter(
              (name: unknown): name is string =>
                typeof name === "string" && name.trim().length > 0
            )
          : [];

        if (names.length === 0) {
          throw new Error("Holdy could not recognise clear employee names in that image.");
        }

        messageText = `${text || "Please identify these employee names."}

Names recognised from the attached image:
${names.join("\n")}`;
      }

      const recentMessages = [
        ...messages,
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
        ...chatMessages,
        { role: "assistant", content: "" },
      ]);

      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: chatMessages,
          conversationId: activeConversationId,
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
          typeof event.action === "string" &&
          event.args &&
          typeof event.args === "object" &&
          !Array.isArray(event.args)
        ) {
          setPendingAction({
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
            body: JSON.stringify({ format: event.format }),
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

          <span className="text-sm font-semibold text-purple-300">
            ✨ Holdy AI
          </span>
        </nav>

        <section className="flex flex-1 flex-col items-center justify-center py-12">
          {messages.length === 0 ? (
            <div className="mb-10 max-w-2xl text-center">
              <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-purple-400/30 bg-purple-400/10 text-3xl">
                ✨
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
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {message.content}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      message.content
                    )}
                  </div>
                </div>
              ))}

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
                <p className="text-sm text-slate-500">Holdy AI is thinking...</p>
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
                if (file && file.size > 5 * 1024 * 1024) {
                  alert("Please choose an image smaller than 5 MB.");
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
              title="Attach an employee-list image"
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
