import { motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

export interface AiSuggestion {
  icon: LucideIcon;
  label: string;
  /** The exact question sent when the chip is clicked. */
  query: string;
}

export interface AiSuggestionChipsProps {
  suggestions: AiSuggestion[];
  onSelect: (query: string) => void;
  disabled?: boolean;
}

/**
 * Quick-question chips shared by the /ai page and the ⌘K overlay. Clicking
 * sends the query text directly (the pre-4i overlay set state and then read
 * the stale value, so the first click sent nothing — AUDIT B38).
 */
export default function AiSuggestionChips({ suggestions, onSelect, disabled }: AiSuggestionChipsProps) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {suggestions.map((s, i) => (
        <motion.button
          key={s.query}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(s.query)}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
          transition={{ delay: i * 0.06, type: "spring", stiffness: 320, damping: 28 }}
          className="p-4 rounded-2xl border border-border bg-card hover:bg-primary/5 hover:border-primary/30 text-left transition-colors flex items-center gap-3 disabled:opacity-50 disabled:pointer-events-none"
        >
          <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/20">
            <s.icon className="w-5 h-5" />
          </span>
          <span className="text-sm font-medium text-foreground/80">{s.label}</span>
        </motion.button>
      ))}
    </div>
  );
}
