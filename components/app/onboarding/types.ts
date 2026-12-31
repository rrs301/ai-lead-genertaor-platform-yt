export const QUESTION_IDS = [
  "product",
  "customerType",
  "roles",
  "companySize",
  "signals",
  "channels",
  "focus",
] as const;

export type QuestionId = (typeof QUESTION_IDS)[number];
export type WizardStage = QuestionId | "research" | "review";
