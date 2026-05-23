"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Plus, MessageSquare, Trash2, Menu, X } from "lucide-react";

/* ── Types ─────────────────────────────────────────── */

interface Message {
  id?: string;
  role: "user" | "assistant";
  content: string;
}

interface Conversation {
  id: string;
  title: string;
  message_count: number;
  created_at: string;
}

/* ── Helpers ───────────────────────────────────────── */

const API = "/api/backend";

async function fetchJSON(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 100)}`);
  }
  return res.json();
}

/* ── Main Component ────────────────────────────────── */

export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const chatRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load conversation list on mount
  useEffect(() => {
    fetchJSON(`${API}/v1/conversations`)
      .then(setConversations)
      .catch(() => {});
  }, []);

  // Auto-scroll on new messages
  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const loadConversation = async (id: string) => {
    const data = await fetchJSON(`${API}/v1/conversations/${id}`);
    setCurrentId(id);
    setMessages(data.messages ?? []);
  };

  const newConversation = () => {
    setCurrentId(null);
    setMessages([]);
    setInput("");
  };

  const deleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await fetchJSON(`${API}/v1/conversations/${id}`, { method: "DELETE" });
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (currentId === id) newConversation();
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");

    const userMsg: Message = { role: "user", content: text };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setStreaming(true);

    try {
      const params = new URLSearchParams();
      if (currentId) params.set("conversation_id", currentId);

      const res = await fetch(`${API}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: currentId || undefined, message: text }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let assistantMsg: Message = { role: "assistant", content: "" };
      let gotMeta = false;
      let newConvId = currentId;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "meta" && data.conversation_id) {
              newConvId = data.conversation_id;
              if (!gotMeta) {
                gotMeta = true;
                setCurrentId(newConvId);
                // Refresh conversation list
                fetchJSON(`${API}/v1/conversations`).then(setConversations).catch(() => {});
              }
            }
            if (data.type === "delta" && data.content) {
              assistantMsg.content += data.content;
              setMessages([...updated, { ...assistantMsg }]);
            }
          } catch {}
        }
      }

      if (assistantMsg.content) {
        setMessages([...updated, assistantMsg]);
        if (newConvId && newConvId !== currentId) {
          setCurrentId(newConvId);
          fetchJSON(`${API}/v1/conversations`).then(setConversations).catch(() => {});
        }
      }
    } catch (err: any) {
      setMessages([...updated, { role: "assistant", content: `❌ 错误: ${err.message}` }]);
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  /* ── Render ──────────────────────────────────────── */

  return (
    <div className="flex h-dvh">
      {/* ── Sidebar ── */}
      <aside
        className={`${
          sidebarOpen ? "w-72" : "w-0"
        } transition-all duration-200 bg-[#1a1a1a] border-r border-[#2e2e2e] flex flex-col overflow-hidden shrink-0`}
      >
        <div className="p-3 flex items-center justify-between border-b border-[#2e2e2e]">
          <h1 className="text-sm font-semibold text-[#a0a0a0] tracking-wide">VIBE CHAT</h1>
          <button
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[#252525] text-[#a0a0a0]"
          >
            <X size={16} />
          </button>
        </div>

        <button
          onClick={newConversation}
          className="mx-3 mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-[#252525] hover:bg-[#2e2e2e] text-sm text-[#e8e8e8] transition-colors"
        >
          <Plus size={16} />
          新对话
        </button>

        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.map((c) => (
            <button
              key={c.id}
              onClick={() => loadConversation(c.id)}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors group ${
                currentId === c.id
                  ? "bg-[#6c5ce7]/10 text-[#6c5ce7]"
                  : "text-[#a0a0a0] hover:bg-[#252525] hover:text-[#e8e8e8]"
              }`}
            >
              <MessageSquare size={14} className="shrink-0" />
              <span className="truncate flex-1">{c.title}</span>
              <span className="text-xs text-[#555]">{c.message_count}</span>
              <Trash2
                size={14}
                onClick={(e) => deleteConversation(c.id, e)}
                className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-300 transition-all shrink-0"
              />
            </button>
          ))}
        </nav>
      </aside>

      {/* ── Main ── */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="flex items-center gap-2 px-4 py-2 border-b border-[#2e2e2e] bg-[#1a1a1a]">
          {!sidebarOpen && (
            <button onClick={() => setSidebarOpen(true)} className="p-1.5 rounded-lg hover:bg-[#252525] text-[#a0a0a0]">
              <Menu size={18} />
            </button>
          )}
          <span className="text-xs text-[#555]">
            {currentId ? `对话中` : "新对话"}
          </span>
        </header>

        {/* Messages */}
        <div ref={chatRef} className="flex-1 overflow-y-auto px-4 py-6 space-y-4 max-w-3xl mx-auto w-full">
          {messages.length === 0 && !streaming && (
            <div className="flex flex-col items-center justify-center h-full text-[#555]">
              <MessageSquare size={40} className="mb-3 opacity-30" />
              <p className="text-sm">开始一段新对话</p>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`msg-enter flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-[#6c5ce7] text-white rounded-br-md"
                    : "bg-[#252525] text-[#e8e8e8] rounded-bl-md"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {streaming && messages[messages.length - 1]?.role === "assistant" && (
            <div className="flex justify-start">
              <div className="max-w-[80%] rounded-2xl rounded-bl-md px-4 py-2.5 text-sm bg-[#252525]">
                <span className="inline-block w-2 h-4 bg-[#6c5ce7] animate-pulse rounded-sm" />
              </div>
            </div>
          )}
        </div>

        {/* Input area */}
        <div className="border-t border-[#2e2e2e] bg-[#1a1a1a] p-4">
          <div className="max-w-3xl mx-auto flex gap-2 items-end">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="输入消息... (Enter 发送, Shift+Enter 换行)"
              rows={1}
              className="flex-1 resize-none bg-[#252525] border border-[#2e2e2e] rounded-xl px-4 py-3 text-sm text-[#e8e8e8] placeholder-[#555] focus:outline-none focus:border-[#6c5ce7] transition-colors"
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || streaming}
              className="p-3 rounded-xl bg-[#6c5ce7] hover:bg-[#7c6cf7] disabled:opacity-30 disabled:cursor-not-allowed transition-all text-white"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
