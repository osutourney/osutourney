/** Generated names read `Challenger · Group A`: only the word "Group" is translated. */
export function groupLabel(t: (key: string, vars?: Record<string, string | number>) => string, name: string): string {
  return name.replace(/\bGroup (\S+)$/, (_, letter: string) => t("dashboard:groups.group", { name: letter }))
}
