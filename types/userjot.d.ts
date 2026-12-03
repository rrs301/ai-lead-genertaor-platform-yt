export interface UserJotUser {
  id: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  avatar?: string;
  signature?: string;
}

export interface UserJotApi {
  init: (
    projectId: string,
    options?: {
      widget?: boolean | { launcher?: boolean; position?: "left" | "right"; theme?: "auto" | "light" | "dark" };
      trigger?: "default" | "custom";
      position?: "left" | "right";
      theme?: "auto" | "light" | "dark";
      onReady?: () => void;
    }
  ) => void;
  identify: (user: UserJotUser | null) => void;
  showWidget?: (options?: { section?: "feedback" | "roadmap" | "changelog" }) => void;
  open?: (options?: { to?: "feedback" | "roadmap" | "changelog" }) => void;
  logout?: () => void;
}

declare global {
  interface Window {
    uj?: UserJotApi;
    $ujq?: unknown[][];
  }
}

export {};
