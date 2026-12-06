import { motion, useReducedMotion } from "framer-motion";
import { Bot, User } from "lucide-react";

export interface AiMessageBubbleProps {
  role: "user" | "assistant";
  content: string;
  /** Where an assistant answer came from — shown as a small caption so a
   *  data-computed demo answer is never mistaken for model output. */
  source?: "local-data" | "model";
}

/** One chat message in either assistant surface (page or ⌘K overlay). */
export default function AiMessageBubble({ role, content, source }: AiMessageBubbleProps) {
  const reduceMotion = useReducedMotion();
  const isAssistant = role === "assistant";
  return (
    <motion.div
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className={`flex gap-3 ${isAssistant ? "" : "flex-row-reverse"}`}
    >
      <div
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
          isAssistant
            ? "bg-primary/10 text-primary border-primary/20"
            : "bg-muted text-muted-foreground border-border"
        }`}
      >
        {isAssistant ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
      </div>
      <div className={`max-w-[85%] ${isAssistant ? "" : "flex flex-col items-end"}`}>
        <div
          className={`text-sm leading-relaxed whitespace-pre-wrap ${
            isAssistant
              ? "text-foreground py-1"
              : "bg-primary text-primary-foreground px-4 py-2.5 rounded-2xl rounded-tr-sm"
          }`}
        >
          {content}
        </div>
        {isAssistant && source && (
          <p className="text-[11px] text-muted-foreground mt-1">
            {source === "local-data" ? "Computed from workspace data · demo assistant" : "AI model · grounded in workspace data"}
          </p>
        )}
      </div>
    </motion.div>
  );
}
