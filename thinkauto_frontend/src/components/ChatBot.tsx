import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  Bot,
  Check,
  Copy,
  Loader2,
  Mail,
  Maximize2,
  MessageSquareText,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  SquarePen,
  Ticket,
  Wifi,
  X,
  type LucideIcon,
} from "lucide-react";
import api from "@/lib/api";
import ChatMarkdown from "@/components/ChatMarkdown";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  time: number;
  error?: boolean;
}

const STORAGE_KEY = "thinkauto-chat";
const MAX_LENGTH = 1000;
const MAX_HISTORY = 10;
const ERROR_TEXT = "I couldn't reach the assistant just now. Please try again in a moment.";

const WELCOME = `Hi! I'm **ThinkAuto AI**, your IT support assistant. I can help you with:

- Using ThinkAuto: signing up, raising tickets and tracking their status
- Raising a ticket by email
- Quick fixes for network, hardware, software and access issues

What can I help you with today?`;

const SUGGESTIONS: { icon: LucideIcon; text: string }[] = [
  { icon: Ticket, text: "How do I raise a ticket?" },
  { icon: Mail, text: "Can I raise a ticket by email?" },
  { icon: Wifi, text: "My Wi-Fi keeps disconnecting" },
  { icon: ShieldCheck, text: "How does OTP verification work?" },
];

const createMessage = (role: Message["role"], content: string, error = false): Message => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  role,
  content,
  time: Date.now(),
  error,
});

const loadMessages = (): Message[] => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

const formatTime = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const IconButton = ({ label, onClick, children, className = "" }: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${className}`}
  >
    {children}
  </button>
);

const BotAvatar = () => (
  <div className="gradient-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-md shadow-primary/20">
    <Bot className="h-4 w-4 text-primary-foreground" />
  </div>
);

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable: nothing to do */
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-white/[0.06] hover:text-foreground"
    >
      {copied ? <Check className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
};

const BotMessage = ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => (
  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="group flex gap-3">
    <BotAvatar />
    <div className="min-w-0 flex-1 pt-0.5 text-[14px] leading-relaxed text-foreground/90">
      {children}
      {footer && (
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          {footer}
        </div>
      )}
    </div>
  </motion.div>
);

const ChatBot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<Message[]>(loadMessages);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.filter((m) => !m.error)));
  }, [messages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isLoading, isOpen]);

  // Grow the input with its content, up to its max height
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [input, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    // Skip auto-focus on phones so the keyboard doesn't cover the conversation
    if (window.matchMedia("(min-width: 640px)").matches) inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setIsOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  const ask = async (text: string, history: Message[]) => {
    setIsLoading(true);
    try {
      const { response } = await api.post("/chat/message", {
        userMessage: text,
        conversationHistory: history.slice(-MAX_HISTORY).map(({ role, content }) => ({ role, content })),
      });
      if (!response) throw new Error("Empty response");
      setMessages((prev) => [...prev, createMessage("assistant", response)]);
    } catch {
      setMessages((prev) => [...prev, createMessage("assistant", ERROR_TEXT, true)]);
    } finally {
      setIsLoading(false);
    }
  };

  const send = (raw: string = input) => {
    const text = raw.trim();
    if (!text || isLoading) return;
    const history = messages.filter((m) => !m.error);
    setInput("");
    setMessages([...history, createMessage("user", text)]);
    ask(text, history);
  };

  const retry = () => {
    const history = messages.filter((m) => !m.error);
    const last = history[history.length - 1];
    if (isLoading || last?.role !== "user") return;
    setMessages(history);
    ask(last.content, history.slice(0, -1));
  };

  const newChat = () => {
    if (isLoading) return;
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  };

  return (
    <>
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            type="button"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setIsOpen(true)}
            aria-label="Open ThinkAuto AI assistant"
            className="gradient-primary glow-orange fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full shadow-2xl sm:bottom-6 sm:right-6"
          >
            <MessageSquareText className="h-6 w-6 text-primary-foreground" />
            <span className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full border-2 border-background bg-green-500" />
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            role="dialog"
            aria-label="ThinkAuto AI assistant"
            className={`fixed inset-0 z-50 flex origin-bottom-right flex-col overflow-hidden bg-card/95 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.75)] backdrop-blur-2xl transition-[width,height] duration-300 sm:inset-auto sm:bottom-6 sm:right-6 sm:rounded-3xl sm:border sm:border-white/10 ${
              isExpanded
                ? "sm:h-[calc(100dvh-3rem)] sm:w-[min(760px,calc(100vw-3rem))]"
                : "sm:h-[min(640px,calc(100dvh-3rem))] sm:w-[400px]"
            }`}
          >
            {/* Header */}
            <div className="relative flex items-center gap-3 border-b border-white/[0.06] bg-gradient-to-r from-primary/[0.14] via-primary/[0.04] to-transparent px-4 py-3">
              <div className="relative">
                <div className="gradient-primary flex h-10 w-10 items-center justify-center rounded-2xl shadow-lg shadow-primary/25">
                  <Bot className="h-5 w-5 text-primary-foreground" />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card bg-green-500" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-[15px] font-semibold text-foreground">ThinkAuto AI</p>
                <p className="truncate text-xs text-muted-foreground">
                  {isLoading ? "Typing…" : "IT support assistant · Online"}
                </p>
              </div>
              <div className="flex items-center">
                <IconButton label="New chat" onClick={newChat}>
                  <SquarePen className="h-4 w-4" />
                </IconButton>
                <IconButton label={isExpanded ? "Collapse" : "Expand"} onClick={() => setIsExpanded((v) => !v)} className="hidden sm:inline-flex">
                  {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </IconButton>
                <IconButton label="Close chat" onClick={() => setIsOpen(false)}>
                  <X className="h-[18px] w-[18px]" />
                </IconButton>
              </div>
              <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
            </div>

            {/* Conversation */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain" aria-live="polite">
              <div className={`mx-auto space-y-6 px-4 py-5 ${isExpanded ? "max-w-2xl" : ""}`}>
                <BotMessage>
                  <ChatMarkdown content={WELCOME} />
                  {messages.length === 0 && (
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {SUGGESTIONS.map(({ icon: Icon, text }) => (
                        <button
                          key={text}
                          type="button"
                          onClick={() => send(text)}
                          className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left text-[13px] text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-foreground"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-primary" />
                          <span>{text}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </BotMessage>

                {messages.map((msg) =>
                  msg.role === "user" ? (
                    <motion.div key={msg.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-end">
                      <div className="gradient-primary max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md px-4 py-2.5 text-[14px] leading-relaxed text-primary-foreground shadow-lg shadow-primary/20">
                        {msg.content}
                      </div>
                      <span className="mt-1 px-1 text-[11px] text-muted-foreground">{formatTime(msg.time)}</span>
                    </motion.div>
                  ) : msg.error ? (
                    <BotMessage key={msg.id}>
                      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[13px]">
                        <span className="flex-1">{msg.content}</span>
                        <button
                          type="button"
                          onClick={retry}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-white/[0.06]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Retry
                        </button>
                      </div>
                    </BotMessage>
                  ) : (
                    <BotMessage
                      key={msg.id}
                      footer={
                        <>
                          <span>{formatTime(msg.time)}</span>
                          <CopyButton text={msg.content} />
                        </>
                      }
                    >
                      <ChatMarkdown content={msg.content} />
                    </BotMessage>
                  )
                )}

                {isLoading && (
                  <BotMessage>
                    <div className="flex h-6 items-center gap-1.5" aria-label="ThinkAuto AI is typing">
                      {[0, 1, 2].map((n) => (
                        <motion.span
                          key={n}
                          className="h-2 w-2 rounded-full bg-primary"
                          animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                          transition={{ repeat: Infinity, duration: 1, delay: n * 0.15 }}
                        />
                      ))}
                    </div>
                  </BotMessage>
                )}
              </div>
            </div>

            {/* Composer */}
            <div className="border-t border-white/[0.06] px-3 pb-3 pt-3 sm:px-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className={`mx-auto flex items-end gap-2 rounded-2xl border border-white/10 bg-background/60 py-1.5 pl-4 pr-1.5 transition-colors focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15 ${isExpanded ? "max-w-2xl" : ""}`}
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  maxLength={MAX_LENGTH}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Ask about tickets or an IT issue…"
                  aria-label="Message ThinkAuto AI"
                  className="max-h-36 min-w-0 flex-1 resize-none bg-transparent py-2 text-[14px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
                />
                <button
                  type="submit"
                  disabled={isLoading || !input.trim()}
                  aria-label="Send message"
                  className="gradient-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-primary-foreground shadow-md shadow-primary/25 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" strokeWidth={2.5} />}
                </button>
              </form>
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                {input.length > MAX_LENGTH * 0.8
                  ? `${input.length} / ${MAX_LENGTH} characters`
                  : "AI can make mistakes. Raise a ticket for anything urgent."}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ChatBot;
