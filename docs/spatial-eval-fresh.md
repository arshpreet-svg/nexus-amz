# Spatial scan across neighbouring wards (experiment)

Wards are neighbours when their cells touch in the dashboard's schematic grid (eight-neighbourhood). That is a drawing convenience, not real ward adjacency, which needs the BMC ward map. A planted gastro outbreak starts in ward H/E and spills into its 8 neighbours, days 24 to 46, peak per day extra bills shown below. The scan is an expectation-based Poisson scan over each ward plus its neighbours, with its threshold (log-likelihood ratio 12.5) set on 10 outbreak-free seasons so it gives at most 1 false episode per season. Detected means an alert on the right group in the right cluster; the shipped detector is credited for an alert in any ward of the cluster. Results are over 45 held-out seasons.

| Case | Peak extra bills per day: centre, each neighbour | Shipped detector: detected | Delay from start | Scan: detected | Delay from start |
|---|---|---|---|---|---|
| Strong centre, weak neighbours | 10, 4 | 41/45 | 7.4 | 45/45 | 5.3 |
| Weak centre, weak neighbours | 5, 3 | 30/45 | 8.7 | 43/45 | 7.5 |
| Very weak everywhere | 3, 2 | 12/45 | 9.9 | 18/45 | 8.4 |

False alerts per season elsewhere: shipped detector 0.27, scan 1.09.

## Seeds

Test seeds 401 to 445; threshold set on seeds 211 to 220. Compare with docs/spatial-eval.md, which uses other seeds. All outbreaks are simulated.
