import * as React from "react"
import { codeToTokens, type GrammarState, type ThemedToken } from "shiki"

// Keep a small, explicit language allowlist for the code block UI.
const languages = new Set([
  "bash",
  "css",
  "diff",
  "html",
  "javascript",
  "json",
  "jsx",
  "markdown",
  "python",
  "sql",
  "tsx",
  "typescript",
  "yaml",
  "ansi",
])

const aliases: Record<string, string> = {
  js: "javascript",
  md: "markdown",
  py: "python",
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  ts: "typescript",
  yml: "yaml",
  zsh: "bash",
}

function getLanguage(language: string) {
  const name = language.toLowerCase()
  const resolved = aliases[name] ?? name
  return languages.has(resolved) ? resolved : null
}

type HighlightResult = {
  lines: React.ReactNode[][]
  state?: GrammarState
}

export type CodeHighlighter = {
  highlight(code: string, state?: GrammarState): Promise<HighlightResult>
}

// Loads a language and returns a highlighter for it, or null for a language
// that is not listed.
export async function loadHighlighter(language: string): Promise<CodeHighlighter | null> {
  const lang = getLanguage(language)
  if (!lang) return null

  return {
    // Returns one React node per line, and the grammar state after the last
    // line. Pass that state back to continue where the code left off.
    async highlight(code: string, state?: GrammarState) {
      const tokenize = async (text: string) =>
        (await codeToTokens(text, {
          lang: lang as Parameters<typeof codeToTokens>[1]["lang"],
          themes: { light: "github-light", dark: "github-dark" },
          defaultColor: false,
          grammarState: state,
        })).tokens;

      // ANSI has no grammar state, so each line is tokenized on its own and
      // gets the same colors whether it arrives in one piece or streams.
      const tokens =
        lang === "ansi"
          ? (await Promise.all(code.split("\n").map((line) => tokenize(line)))).flat()
          : await tokenize(code)

      return {
        lines: tokens.map((line: ThemedToken[]) =>
          line.map((token, index) => (
            <span
              key={index}
              style={token.htmlStyle as React.CSSProperties}
              className="text-(--shiki-light) dark:text-(--shiki-dark)"
            >
              {token.content}
            </span>
          ))
        ),
        state: undefined,
      }
    },
  }
}

// Returns one React node per line, or null for a language that is not listed.
export async function highlightCode(code: string, language: string) {
  const highlighter = await loadHighlighter(language)
  return highlighter ? (await highlighter.highlight(code)).lines : null
}
