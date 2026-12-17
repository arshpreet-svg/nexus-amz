export const LANGS = [
  { id: 'en', label: 'English' },
  { id: 'mr', label: 'Marathi' },
  { id: 'hi', label: 'Hindi' }
];
export const MAX_LEN = 300;
export const MIN_LEN = 20;

const HEAD = { en: w => `Health notice for ${w}: `, mr: w => `${w} साठी आरोग्य सूचना: `, hi: w => `${w} के लिए स्वास्थ्य सूचना: ` };
const HELP = { en: 'Helpline: ', mr: 'हेल्पलाइन: ', hi: 'हेल्पलाइन: ' };

const BODY = {
  gastro: {
    en: 'more people may be falling ill with stomach infections. Drink boiled or chlorinated water, use ORS for loose motions, wash hands, and see a doctor early for children or if it does not settle.',
    mr: 'पोटाच्या संसर्गाने आजारी पडणाऱ्यांची संख्या वाढू शकते. पाणी उकळून किंवा क्लोरीन टाकून प्या, जुलाबात ओआरएस घ्या, हात धुवा, आणि लहान मुलांमध्ये किंवा बरे न झाल्यास लवकर डॉक्टरांना दाखवा.',
    hi: 'पेट के संक्रमण से बीमार होने वाले लोग बढ़ सकते हैं। पानी उबालकर या क्लोरीन डालकर पिएँ, दस्त में ओआरएस लें, हाथ धोएँ, और बच्चों में या ठीक न होने पर जल्दी डॉक्टर को दिखाएँ।'
  },
  dengue: {
    en: 'more people may be falling ill with dengue-like fever. Do not let water stand in coolers, pots or tyres, use nets or repellent, see a doctor if fever lasts over two days, and avoid aspirin or ibuprofen unless a doctor advises.',
    mr: 'डेंग्यूसारख्या तापाने आजारी पडणारे लोक वाढू शकतात. कुलर, कुंड्या, टायरमध्ये पाणी साचू देऊ नका, मच्छरदाणी किंवा रिपेलंट वापरा, ताप दोन दिवसांहून जास्त राहिल्यास डॉक्टरांना दाखवा; डॉक्टरांच्या सल्ल्याशिवाय अ‍ॅस्पिरिन, आयब्युप्रोफेन घेऊ नका.',
    hi: 'डेंगू जैसे बुखार से बीमार लोग बढ़ सकते हैं। कूलर, गमलों और टायरों में पानी जमा न होने दें, मच्छरदानी या रिपेलेंट का उपयोग करें, बुखार दो दिन से अधिक रहे तो डॉक्टर को दिखाएँ, और डॉक्टर की सलाह के बिना एस्पिरिन या आइबुप्रोफेन न लें।'
  },
  lepto: {
    en: 'the risk of leptospirosis from flood water may be higher. Avoid wading through flood or dirty water, wear boots if you must, cover cuts, and see a doctor at once if fever with body aches starts within two weeks of contact.',
    mr: 'पुराच्या पाण्यामुळे पसरणाऱ्या लेप्टोस्पायरोसिसचा धोका वाढू शकतो. पूर किंवा घाण पाण्यातून चालणे टाळा, गरज असल्यास बूट घाला आणि जखमा झाकून ठेवा. संपर्कानंतर दोन आठवड्यांत ताप आणि अंगदुखी झाल्यास लगेच डॉक्टरांना दाखवा.',
    hi: 'बाढ़ के पानी से फैलने वाले लेप्टोस्पायरोसिस का खतरा बढ़ सकता है। बाढ़ या गंदे पानी में चलने से बचें, ज़रूरी हो तो जूते पहनें और घाव ढकें। संपर्क के बाद दो सप्ताह के भीतर बुखार और बदन दर्द हो तो तुरंत डॉक्टर को दिखाएँ।'
  },
  malaria: {
    en: 'the risk of malaria may be higher. If you have fever with chills, get tested at the nearest health centre, sleep under a net, and do not let water collect around your home.',
    mr: 'हिवतापाचा धोका वाढू शकतो. थंडीसह ताप आल्यास जवळच्या आरोग्य केंद्रात तपासणी करून घ्या, मच्छरदाणीत झोपा आणि घराभोवती पाणी साचू देऊ नका.',
    hi: 'मलेरिया का खतरा बढ़ सकता है। ठंड के साथ बुखार हो तो नज़दीकी स्वास्थ्य केंद्र पर जाँच कराएँ, मच्छरदानी में सोएँ और घर के आसपास पानी जमा न होने दें।'
  },
  fever: {
    en: 'more people may be falling ill with fever. Rest, drink plenty of fluids, and see a doctor if fever lasts beyond two days or if there is trouble breathing.',
    mr: 'तापाने आजारी पडणारे लोक वाढू शकतात. विश्रांती घ्या, भरपूर द्रवपदार्थ प्या, आणि ताप दोन दिवसांपेक्षा जास्त राहिल्यास किंवा श्वास घ्यायला त्रास झाल्यास डॉक्टरांना दाखवा.',
    hi: 'बुखार से बीमार लोग बढ़ सकते हैं। आराम करें, खूब तरल पदार्थ लें, और बुखार दो दिन से अधिक रहे या साँस लेने में तकलीफ हो तो डॉक्टर को दिखाएँ।'
  },
  respiratory: {
    en: 'more people may be falling ill with cough, cold or flu-like illness. Cover your mouth when coughing, wash hands, wear a mask in crowds, and see a doctor at once if breathing is difficult.',
    mr: 'सर्दी, खोकला आणि फ्लूसारखे आजार वाढू शकतात. खोकताना तोंड झाका, हात धुवा, गर्दीत मास्क घाला, आणि श्वास घ्यायला त्रास झाल्यास लगेच डॉक्टरांना दाखवा.',
    hi: 'खाँसी, जुकाम और फ्लू जैसी बीमारी बढ़ सकती है। खाँसते समय मुँह ढकें, हाथ धोएँ, भीड़ में मास्क पहनें, और साँस लेने में तकलीफ हो तो तुरंत डॉक्टर को दिखाएँ।'
  }
};

export function draftAdvisory({ wardName, syndrome, helpline = null }) {
  const body = BODY[syndrome];
  if (!body) return null;
  const out = {};
  for (const { id } of LANGS) {
    const first = body[id];
    const text = id === 'en' ? HEAD.en(wardName) + first : HEAD[id](wardName) + first;
    out[id] = helpline ? `${text} ${HELP[id]}${helpline}` : text;
  }
  return out;
}

const DIGIT = /[0-9०-९]/;
const COUNT_WORDS = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|several|few|many)\s+(more\s+)?(people|persons|patients|cases|residents|children|families|households|deaths)\b/i;

export function checkAdvisoryText(text, helpline = null) {
  if (typeof text !== 'string') return 'is missing';
  const t = text.trim();
  const n = [...t].length;
  if (n < MIN_LEN) return `is too short (at least ${MIN_LEN} characters)`;
  if (n > MAX_LEN) return `is too long (${n} characters; at most ${MAX_LEN})`;
  const rest = helpline ? t.split(helpline).join(' ') : t;
  if (DIGIT.test(rest)) return 'must not contain numbers, so it can never state a count. Only the helpline number may contain digits';
  if (COUNT_WORDS.test(rest)) return 'must not state a number of people. Describe the risk and the action, not how many are ill';
  return null;
}

export function checkAdvisoryTexts(texts, helpline = null) {
  const problems = [];
  for (const { id, label } of LANGS) {
    const p = checkAdvisoryText(texts && texts[id], helpline);
    if (p) problems.push(`${label} text ${p}.`);
  }
  return problems;
}
