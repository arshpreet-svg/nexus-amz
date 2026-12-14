# Spatial scan across neighbouring wards (experiment)

Wards are neighbours when their cells touch in the dashboard's schematic grid (eight-neighbourhood). That is a drawing convenience, not real ward adjacency, which needs the BMC ward map. A planted gastro outbreak starts in ward H/E and spills into its 8 neighbours, days 24 to 46, peak per day extra bills shown below. The scan is an expectation-based Poisson scan over each ward plus its neighbours, with its threshold (log-likelihood ratio 13) set on 10 outbreak-free seasons so it gives at most 1 false episode per season. Detected means an alert on the right group in the right cluster; the shipped detector is credited for an alert in any ward of the cluster. Results are over 45 held-out seasons.

| Case | Peak extra bills per day: centre, each neighbour | Shipped detector: detected | Delay from start | Scan: detected | Delay from start |
|---|---|---|---|---|---|
| Strong centre, weak neighbours | 10, 4 | 45/45 | 7.3 | 45/45 | 6.3 |
| Weak centre, weak neighbours | 5, 3 | 39/45 | 9.5 | 41/45 | 8.8 |
| Very weak everywhere | 3, 2 | 20/45 | 10.4 | 25/45 | 10.4 |

False alerts per season elsewhere: shipped detector 0.36, scan 0.98.

## Reading

The scan flags weak, spread-out outbreaks a little earlier and a little more often than the single-ward detector (by a day or so, and 2 to 5 outbreaks out of 45). It does this at about 1 false episode per season against 0.36 for the shipped detector, so the comparison is not budget-matched and the gap could shrink or vanish at equal false-alarm rates. The planted spillover and the schematic adjacency are our own assumptions. The scan is therefore kept as a tested module and an experiment. It is not wired into the dashboard.
