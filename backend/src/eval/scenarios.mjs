export const SCENARIOS = [
  { id: 'clean', label: 'Poisson noise (as shipped)', noise: {} },
  { id: 'moderate', label: 'Moderate: overdispersed counts, 10% day effects, 5% reporting gaps', noise: { nbTheta: 0.02, volSigma: 0.1, synSigma: 0.1, dropout: 0.05 } },
  { id: 'heavy', label: 'Heavy: strong overdispersion, 20% day effects, 15% reporting gaps', noise: { nbTheta: 0.05, volSigma: 0.2, synSigma: 0.2, dropout: 0.15 } },
  { id: 'severe', label: 'Severe: 30% day effects, 25% reporting gaps', noise: { nbTheta: 0.1, volSigma: 0.3, synSigma: 0.3, dropout: 0.25 } },
  { id: 'only-dispersion', label: 'Only overdispersed counts (negative binomial)', noise: { nbTheta: 0.05 } },
  { id: 'only-volume', label: 'Only shared daily volume swings (20%)', noise: { volSigma: 0.2 } },
  { id: 'only-promotions', label: 'Only per-group demand swings, e.g. promotions (20%)', noise: { synSigma: 0.2 } },
  { id: 'only-gaps', label: 'Only reporting gaps on 15% of days', noise: { dropout: 0.15 } }
];

export const DELAYS = [3, 5, 7, 10];
