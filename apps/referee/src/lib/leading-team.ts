/** Name of the team ahead on the score, or nothing on a tie. */
export function leadingTeam(redScore: number, blueScore: number, redName: string, blueName: string): string | undefined {
  if (redScore === blueScore) return undefined
  return redScore > blueScore ? redName : blueName
}
