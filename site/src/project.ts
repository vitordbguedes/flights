export const REPOSITORY = "https://github.com/vitordbguedes/flights";

export const repositoryFile = (path: string): string => `${REPOSITORY}/blob/main/${path}`;

export const STACK = [
  "Python 3.12",
  "Pydantic",
  "GitHub Actions",
  "SerpApi",
  "Gemini",
  "Telegram",
  "TypeScript",
  "Preact",
  "Vite",
] as const;

/** Conferido por `tools/check_project.py` contra as suítes de teste. */
export const TESTS = { python: 246, shared: 87, browser: 32 } as const;
