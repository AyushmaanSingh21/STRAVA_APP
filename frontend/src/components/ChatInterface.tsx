import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Copy, X } from "lucide-react";
import { Flame, Sparkles } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { chatWithAI } from "../services/roastAPI";
import { isMockMode } from "@/utils/mockData";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

interface ChatInterfaceProps {
  onEndSession: (messageCount?: number) => void;
  userData?: any;
  roastText?: string;
}

const MOCK_REPLIES = [
  "Because your splits look like a heartbeat monitor having second thoughts. That's why. 💔",
  "Consistency tip: runs don't count if you only do them when the weather agrees. You've had 3 'perfect conditions' days this month. It's running, not a tea ceremony. 🍃",
  "Training wrong? Bold of you to call it training. It's more of a loot drop system with extra cardio. 🎮",
  "Fine — Monday easy, Wednesday intervals, Saturday long run. Do that 4 weeks and I'll run out of material. 🏃‍♂️",
  "Oh you want HARDER? Your last 'tempo run' averaged the speed of a heavy shopping trolley. There. Hard enough? 🔥",
];

const QUICK_REPLIES = [
  "Why did you roast my pace?",
  "How can I improve consistency?",
  "Am I training wrong?",
  "Give me a training plan",
  "Roast me harder",
];

const ChatInterface = ({ onEndSession, userData, roastText }: ChatInterfaceProps) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      role: "assistant",
      content: "Hey! I just roasted you. How are you feeling? 😏",
      timestamp: new Date(),
    },
    {
      id: "2",
      role: "assistant",
      content: "Want me to explain any of those stats?",
      timestamp: new Date(),
    },
    {
      id: "3",
      role: "assistant",
      content: "Or should we talk about how to actually improve?",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(600); // 10 minutes in seconds
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 0) {
          clearInterval(timer);
          onEndSession();
          return 0;
        }
        if (prev === 120) {
          toast({
            title: "Session ending soon!",
            description: "Your session ends in 2:00",
            variant: "destructive",
          });
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onEndSession, toast]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const pushMockReply = () => {
    setIsTyping(true);
    setTimeout(() => {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: MOCK_REPLIES[Math.floor(Math.random() * MOCK_REPLIES.length)],
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiMessage]);
      setIsTyping(false);
    }, 900);
  };

  const handleSend = async (message?: string) => {
    const text = message || input;
    if (!text.trim()) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: text,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsTyping(true);

    if (isMockMode()) {
      pushMockReply();
      return;
    }

    try {
      const history = messages.map((m) => ({
        role: m.role === "assistant" ? "ai" : "user",
        content: m.content,
      }));
      const resp = await chatWithAI(text, history, userData);
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: resp.response || "",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiMessage]);
    } catch (e: any) {
      toast({ title: "Chat failed", description: e?.response?.data?.error || e?.message || "Try again later", variant: "destructive" });
    } finally {
      setIsTyping(false);
    }
  };

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content);
    toast({
      title: "Copied!",
      description: "Message copied to clipboard",
    });
  };

  const roastExcerpt = roastText ? roastText.split("\n").slice(0, 4).join("\n") : "";
  const statsChips = [
    userData?.totalDistance ? { label: "Distance", value: `${userData.totalDistance} km` } : null,
    userData?.avgPace ? { label: "Avg pace", value: `${userData.avgPace} /km` } : null,
    userData?.longestRun ? { label: "Longest", value: `${userData.longestRun} km` } : null,
    userData?.consistencyScore ? { label: "Consistency", value: `${userData.consistencyScore}/10` } : null,
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  return (
    <div className="flex h-full min-h-screen flex-col bg-[#05040a]">
      {/* top bar */}
      <div className="flex items-center justify-between px-5 pt-24 md:px-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ debrief</p>
        <div className="flex items-center gap-3">
          <span
            className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${
              timeRemaining < 120
                ? "animate-pulse bg-[#EF4444]/20 text-[#EF4444]"
                : "bg-[#FFB84D]/15 text-[#FFB84D]"
            }`}
          >
            {formatTime(timeRemaining)}
          </span>
          <button
            onClick={() => onEndSession()}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/70 transition-colors hover:border-white/40 hover:text-white"
            title="End session"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-5 px-5 pb-6 pt-4 md:px-8 lg:grid-cols-5">
        {/* Left: roast recap */}
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="relative flex-1 overflow-hidden rounded-[24px] bg-[#FFD3B6] p-6 text-[#3A1A0E]">
            <div
              className="pointer-events-none absolute inset-0 opacity-50"
              style={{ background: "radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.7), transparent 60%)" }}
            />
            <div className="relative z-10">
              <div className="mb-3 flex items-center gap-2">
                <Flame className="h-4 w-4 text-[#7A3A22]" />
                <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#7A3A22]">
                  The roast, for reference
                </span>
              </div>
              <p className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#3A1A0E]/90 md:text-sm">
                {roastExcerpt || "No roast loaded — this is a fresh session."}
              </p>
              {statsChips.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {statsChips.map((s) => (
                    <div key={s.label} className="rounded-xl border border-black/10 bg-black/[0.04] px-3 py-2">
                      <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-[#3A1A0E]/60">{s.label}</p>
                      <p className="mt-0.5 font-grotesk text-sm uppercase leading-none text-[#3A1A0E]">{s.value}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: chat */}
        <div className="flex h-[60vh] flex-col overflow-hidden rounded-[24px] border border-white/10 bg-[#141317] lg:col-span-3 lg:h-[calc(100vh-16rem)]">
          {/* chat header */}
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFB84D]/15">
                <Sparkles className="h-4 w-4 text-[#FFB84D]" />
              </div>
              <div>
                <h2 className="font-grotesk text-base uppercase leading-none tracking-tight text-white">
                  Talk it out
                </h2>
                <p className="mt-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2EBD85]" /> AI coach online
                </p>
              </div>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/35">Gemini AI</span>
          </div>

          {/* messages */}
          <ScrollArea className="flex-1 px-5 py-4" ref={scrollRef}>
            <div className="space-y-3">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`group max-w-[85%] rounded-2xl px-4 py-3 ${
                      message.role === "user"
                        ? "rounded-br-md bg-[#FFB84D] text-[#3A1A0E]"
                        : "rounded-bl-md border border-white/10 bg-white/[0.05] text-white"
                    }`}
                  >
                    <p className="font-mono text-sm leading-relaxed">{message.content}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="font-mono text-[10px] opacity-50">
                        {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <button
                        onClick={() => handleCopy(message.content)}
                        className="opacity-0 transition-opacity group-hover:opacity-60 hover:!opacity-100"
                        title="Copy"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {isTyping && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.05] px-4 py-3">
                    <div className="flex gap-1.5">
                      <span className="h-2 w-2 animate-bounce rounded-full bg-white/70" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-white/70 [animation-delay:100ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-white/70 [animation-delay:200ms]" />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>

          {/* quick replies + input */}
          <div className="border-t border-white/10 px-5 py-4">
            <div className="mb-3 flex flex-wrap gap-2">
              {QUICK_REPLIES.map((reply) => (
                <Button
                  key={reply}
                  size="sm"
                  variant="outline"
                  onClick={() => handleSend(reply)}
                  className="rounded-full border-white/15 bg-transparent text-xs text-white/70 hover:border-[#FFB84D] hover:bg-[#FFB84D]/10 hover:text-[#FFB84D]"
                >
                  {reply}
                </Button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSend()}
                placeholder="Ask me anything about your training..."
                maxLength={500}
                className="rounded-full border-white/15 bg-white/[0.05] text-white placeholder:text-white/40 focus:border-[#FFB84D]"
              />
              <Button
                onClick={() => handleSend()}
                disabled={!input.trim()}
                className="rounded-full bg-[#FFB84D] px-4 text-black hover:bg-[#e6a63d] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <p className="font-mono text-[10px] text-white/30">Session auto-ends at 0:00</p>
              <p className="font-mono text-[10px] text-white/30">{input.length}/500</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatInterface;
