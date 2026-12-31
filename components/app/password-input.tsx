"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";

type PasswordInputProps = {
  id: string;
  name: string;
  placeholder?: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
};

export function PasswordInput({
  id,
  name,
  placeholder,
  autoComplete,
  minLength,
  required = true,
  invalid = false,
  describedBy,
  className = "",
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");

  return (
    <div className="relative w-full">
      <Input
        key={visible ? "visible" : "masked"}
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        minLength={minLength}
        required={required}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`${className} pr-11`}
      />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-controls={id}
        aria-pressed={visible}
        title={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((current) => !current)}
        className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-white/40 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
      >
        {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
