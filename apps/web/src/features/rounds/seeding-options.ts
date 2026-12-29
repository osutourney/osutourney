

export const SEEDING_METHODS = [
  ["cumulative_score", "seedCumulative"],
  ["average_score", "seedAverage"],
  ["sum_of_placements", "seedSumPlacements"],
  ["average_placement", "seedAvgPlacement"],
  ["percent_max", "seedPercentMax"],
  ["percent_difference", "seedPercentDiff"],
  ["z_sum", "seedZSum"],
  ["z_percentile", "seedZPercentile"],
  ["zipf", "seedZipf"],
] as const
