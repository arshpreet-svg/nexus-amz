const ACTIONS = {
  gastro: [
    'Test drinking-water samples and check for pipeline leaks or sewage mixing in the ward',
    'Run chlorination of local water tanks and issue a boil-water advisory',
    'Stock ORS and zinc at dispensaries and alert nearby hospitals to watch for cholera and typhoid'
  ],
  dengue: [
    'Send breeding-checker teams to construction sites, tyre shops and water tanks',
    'Start fogging and source reduction around the cluster',
    'Alert blood banks and hospitals to expect platelet demand; set up NS1 and rapid testing camps'
  ],
  lepto: [
    'Give doxycycline prophylaxis to residents who waded through flood water',
    'Start rodent control and clear waterlogged areas',
    'Brief nearby hospitals to suspect leptospirosis in fever cases with muscle pain or jaundice'
  ],
  malaria: [
    'Run rapid diagnostic test camps and active fever surveillance door to door',
    'Do larval surveys and anti-larval spraying at stagnant water sites',
    'Check antimalarial stock at ward dispensaries'
  ],
  fever: [
    'Open a fever clinic and test for dengue, malaria and leptospirosis to find the cause',
    'Ask chemists to note any spike in specific medicines alongside paracetamol',
    'Brief local doctors and ASHA workers to report clusters'
  ],
  respiratory: [
    'Check for influenza or H1N1 activity through sentinel clinics',
    'Share mask and hygiene advice in schools and crowded workplaces',
    'Make sure clinics have stock of common antivirals and antibiotics'
  ]
};

export function templateAdvice(ctx) {
  const level = ctx.ratio == null ? 'well above the normal level' : `${ctx.ratio}× the normal level`;
  const detail = ctx.recent == null ? '' : ` (${ctx.recent} bills against about ${ctx.expected} expected)`;
  const lines = [
    `${ctx.syndromeLabel} medicine sales in ward ${ctx.ward} (${ctx.wardName}) are ${level} over the last 3 days${detail}, first flagged on ${ctx.onsetDate}.`,
    'This is an early signal from chemist sales, not confirmed cases. Recommended first steps:'
  ];
  for (const a of ACTIONS[ctx.syndrome] || ACTIONS.fever) lines.push('• ' + a);
  return lines.join('\n');
}
