import * as React from "react";
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "../lib/utils";

interface SignedIntegerInputProps {
  value: number;
  onChange: (value: number) => void;
  allowNegative: boolean;
  ariaLabel?: string;
  compact?: boolean;
  className?: string;
}

const normalizeMinus = (raw: string): string =>
  raw.replace(/[\uFF0D\u2212]/g, "-").replace(/\s+/g, "");

export const SignedIntegerInput: React.FC<SignedIntegerInputProps> = ({
  value,
  onChange,
  allowNegative,
  ariaLabel,
  compact = false,
  className,
}) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const [draft, setDraft] = useState<string>(String(safeValue));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused || (draft !== "" && draft !== "-" && Number(draft) !== safeValue)) {
      setDraft(String(safeValue));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeValue]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    e.currentTarget.select();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const normalized = normalizeMinus(e.target.value);
    const regex = allowNegative ? /^-?\d*$/ : /^\d*$/;
    if (!regex.test(normalized)) return;

    setDraft(normalized);
    if (normalized === "" || normalized === "-") {
      onChange(0);
      return;
    }

    const parsed = parseInt(normalized, 10);
    if (!Number.isNaN(parsed)) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const normalized = normalizeMinus(draft);
    if (normalized === "" || normalized === "-") {
      setDraft("0");
      onChange(0);
      return;
    }

    const parsed = parseInt(normalized, 10);
    if (Number.isNaN(parsed)) {
      setDraft("0");
      onChange(0);
      return;
    }

    // Only clamp negative values when negative isn't allowed AND the prior value wasn't already negative (e.g. legacy isOOS pending).
    const finalValue = !allowNegative && parsed < 0 && safeValue >= 0 ? 0 : parsed;
    setDraft(String(finalValue));
    onChange(finalValue);
  };

  const handleDecrement = () => {
    const next = allowNegative ? safeValue - 1 : Math.max(0, safeValue - 1);
    setDraft(String(next));
    onChange(next);
  };

  const handleIncrement = () => {
    const next = safeValue + 1;
    setDraft(String(next));
    onChange(next);
  };

  const disableDecrement = !allowNegative && safeValue <= 0;

  return (
    <div
      className={cn(
        "flex items-center justify-center bg-m3-surface-container-low border border-m3-outline/10 shadow-inner mx-auto",
        compact ? "gap-1 rounded-xl p-1 w-full max-w-[140px]" : "gap-2 rounded-2xl p-2 w-32",
        className,
      )}
    >
      <button
        type="button"
        disabled={disableDecrement}
        onClick={handleDecrement}
        aria-label={ariaLabel ? `${ariaLabel} -1` : "Decrease"}
        className={cn(
          "flex shrink-0 items-center justify-center bg-m3-surface transition-all border border-m3-outline/5 shadow-sm active:scale-95",
          compact ? "h-6 w-6 lg:h-7 lg:w-7 rounded-lg" : "h-8 w-8 rounded-xl",
          disableDecrement
            ? "cursor-not-allowed opacity-30"
            : "hover:bg-m3-primary hover:text-m3-on-primary",
        )}
      >
        <Minus size={compact ? 12 : 14} />
      </button>
      <input
        type="text"
        inputMode={allowNegative ? "text" : "numeric"}
        pattern={allowNegative ? undefined : "[0-9]*"}
        aria-label={ariaLabel}
        value={draft}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        className={cn(
          "min-w-0 flex-1 bg-transparent text-center font-mono font-bold outline-none focus:bg-white focus:ring-1 focus:ring-m3-primary rounded-lg transition-colors",
          compact ? "text-xs lg:text-sm py-0.5" : "text-base py-1",
          safeValue < 0
            ? "text-red-600"
            : safeValue > 0
              ? "text-m3-primary"
              : "text-m3-on-surface",
        )}
      />
      <button
        type="button"
        onClick={handleIncrement}
        aria-label={ariaLabel ? `${ariaLabel} +1` : "Increase"}
        className={cn(
          "flex shrink-0 items-center justify-center bg-m3-surface transition-all border border-m3-outline/5 shadow-sm active:scale-95 hover:bg-m3-primary hover:text-m3-on-primary",
          compact ? "h-6 w-6 lg:h-7 lg:w-7 rounded-lg" : "h-8 w-8 rounded-xl",
        )}
      >
        <Plus size={compact ? 12 : 14} />
      </button>
    </div>
  );
};

export default SignedIntegerInput;
