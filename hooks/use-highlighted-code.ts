import * as React from "react";
import { loadHighlighter } from "@/lib/highlighter";

export function useHighlightedCode(value: string, language: string) {
  const code = value.endsWith("\n") ? value.slice(0, -1) : value;
  const [result, setResult] = React.useState<{ code: string; language: string; lines: React.ReactNode[] } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void loadHighlighter(language).then(async (highlighter) => {
      if (!highlighter) return;
      const highlighted = await highlighter.highlight(code);
      if (!cancelled) setResult({ code, language, lines: highlighted.lines });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [code, language]);

  return React.useMemo(() => result?.code === code && result.language === language
    ? result.lines
    : code.split("\n"), [code, language, result]);
}
