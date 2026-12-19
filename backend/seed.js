'use strict';
// Sample (random) questions. Admin panel se aap inhe edit/delete kar sakte hain
// aur apne questions add ya bulk-import kar sakte hain.

const DOMAINS = {
  dhyan:   'ध्यान और एकाग्रता / Attention & Focus',
  smaran:  'स्मरण शक्ति / Memory',
  bhavna:  'भावनात्मक संतुलन / Emotional Balance',
  samajik: 'सामाजिक व्यवहार / Social Skills',
  tanav:   'तनाव प्रबंधन / Stress Handling',
  neend:   'नींद और ऊर्जा / Sleep & Energy',
  seekhna: 'सीखना और जिज्ञासा / Learning & Curiosity',
  general: 'सामान्य / General'
};

const FREQ = [
  'अजिबात खरे नाही / Not true at all',
  'कधीच खरे नाही / Rarely true',
  'अधूनमधून खरे / Occasionally true',
  'सहसा खरे / Usually true',
  'बहुतेक खरे / Mostly true'
];
const W_POS = [5, 4, 3, 2, 1];
const W_NEG = [1, 2, 3, 4, 5];

// [English PDF text, isPositive]. The PDF contains 53 Neuro Care statements.
const NEURO = {
  general: [
    ['मी माझ्या कुटुंबासोबत गुणवत्तापूर्ण वेळ घालवतो / I spend quality time with my family.', 1],
    ['जेव्हा मी चिंतेत असतो, तेव्हा मला अनेकदा माझ्या हृदयाचे ठोके ऐकू येतात / When I am nervous, I can often hear my heartbeat.', 0],
    ['मला चिंता करणे थांबवणे कठीण वाटते / I find it difficult to stop worrying.', 0],
    ['सरावाने, मी अनेक क्षेत्रांमध्ये चांगला आणि कुशल होऊ शकतो / With practice, I can be good and skilled in many areas.', 1],
    ['मी माझ्या भावना व्यक्त करण्याबद्दल बोलणे टाळतो / I avoid talking about how I feel.', 0],
    ['जीवन जगण्यासारखे वाटत नाही / Life doesn’t seem worth living.', 0],
    ['शाळा किंवा प्रशिक्षण संस्थेत मला अभ्यासेतर उपक्रमांत किंवा गट चर्चांमध्ये भाग घेण्यास प्रोत्साहन दिले जाते / In school/coaching institute, I am encouraged to participate in extracurricular activities or group discussions.', 1],
    ['मी माझ्या पालकांच्या अपेक्षा पूर्ण करू शकत नाही / I am unable to meet my parent’s expectations.', 0],
    ['मी शैक्षणिक आणि अभ्यासेतर उपक्रमांमध्ये योग्य समतोल साधू शकत नाही / I cannot balance academic and extracurricular activities together.', 0],
    ['माझ्या शाळेत किंवा प्रशिक्षण संस्थेत माझा अपमान झाला आहे / I have faced humiliation in my school/coaching institute.', 0],
    ['मला माझ्या नियमित उपक्रमांमध्ये रस राहिला नाही / I have lost interest in my usual activities.', 0],
    ['माझ्याकडे काही सांगायचे असते तेव्हा माझे शिक्षक ऐकतात / My teachers listen to me when I have something to say.', 1],
    ['कुठली गोष्ट मला अस्वस्थ करेल हे मला समजत नाही / I don’t understand when something will upset me.', 0],
    ['प्रयत्न केला तरी मी वर्गात लक्ष देऊ शकत नाही / I can’t pay attention in class, even if I try.', 0],
    ['माझे मित्र मदतगार आहेत / My friends are helpful.', 1],
    ['माझे वजन माझ्या स्वतःबद्दलच्या भावनांवर परिणाम करते / My weight impacts the way I feel about myself.', 0],
    ['मला काहीही करण्याची इच्छा होत नाही / I don’t feel like doing anything.', 0],
    ['राग आलेला असताना माझ्या शरीराला शारीरिक बदल जाणवतात, जसे की धावणारे हृदय आणि आवळलेल्या मुठी / When angry, I experience physiological sensations (racing heart, clenched fists).', 0],
    ['माझ्या शारीरिक आरोग्यामुळे मला ताण येतो / My physical health stresses me out.', 0],
    ['माझ्या झोपेत अडथळा येतो / I have disturbed sleep.', 0],
    ['मागील वर्षात मी अनेकदा स्वतःला इजा करण्याचा विचार केला आहे / In the past year, I have often thought of harming myself.', 0],
    ['बहुतेक दिवस मला घरी परत जायची इच्छा होत नाही / On most days, I don’t feel like going back home.', 0],
    ['माझे मित्रजण जाणूनबुजून मला संभाषणातून वगळतात / My peers knowingly exclude me from conversations.', 0],
    ['मला शाळेत किंवा प्रशिक्षण संस्थेत अनेकदा त्रास दिला जातो / I am often bullied at school/coaching institute.', 0],
    ['मला माझ्या मित्रमंडळीत आवडले जाते / I am liked by my peers.', 1],
    ['गरज पडल्यावर मी मदत मागतो / I seek support when needed.', 1],
    ['मला शाळेत किंवा प्रशिक्षण संस्थेत जायची इच्छा होत नाही / I don’t feel like going to school/coaching institute.', 0],
    ['मला प्रेम मिळत नाही असे वाटते / I don’t feel loved.', 0],
    ['मी माझ्या एका पालकाला दुसऱ्या पालकांवर शारीरिक राग व्यक्त करताना पाहिले आहे / I have seen one of my parents being physically aggressive towards the other.', 0],
    ['इतरांपेक्षा चांगल्या शैक्षणिक कामगिरीचा दबाव मला जाणवतो / I feel pressure to outperform others academically.', 0],
    ['माझ्या अपंगत्वामुळे माझ्याशी वेगळ्या पद्धतीने वागले जाते / I have been treated differently because of my disability.', 0],
    ['मी माझ्या बहुतेक समस्या सोडवू शकतो / I can solve most of my problems.', 1],
    ['शाळेत किंवा प्रशिक्षण संस्थेत माझे कोणतेही मित्र नाहीत / I don’t have any friends at school/coaching institute.', 0],
    ['मी अनेकदा लोकांवर संताप व्यक्त करतो / I often lash out at people.', 0],
    ['प्रयत्न केले तर मी शाळेत किंवा प्रशिक्षण संस्थेत चांगली कामगिरी करू शकतो / I can perform well in school/coaching institute, if I try.', 1],
    ['मी किती खातो, त्यावर माझे फारसे नियंत्रण नाही या बाबतीत मला चिंता वाटते / I am concerned that I have little to no control over how much I eat.', 0],
    ['प्रौढ व्यक्तीच्या स्पर्शामुळे मला अस्वस्थ वाटले आहे / I have felt uncomfortable due to an adult’s touch.', 0],
    ['मला पटकन रडू येते / I am quick to cry.', 0],
    ['चिंतेत किंवा रागात असताना मी स्वतःला शांत करू शकतो / I am able to calm myself down when nervous/angry.', 1],
    ['मला घरी दुर्लक्षित असल्याची भावना होते / I feel neglected at home.', 0],
    ['काहीतरी वाईट होईल अशी मला चिंता वाटते / I am worried that something bad might happen.', 0],
    ['परीक्षेस बसण्यापूर्वी मी सर्वकाही विसरतो / I forget everything before I sit for an exam.', 0],
    ['इतरांच्या वस्तू किंवा संपत्तीकडे पाहून मला अनेकदा मत्सर वाटतो / I often get jealous of other people’s possessions.', 0],
    ['माझ्या वर्गमित्रांनी माझ्याबद्दल अफवा पसरवतात / My classmates spread rumors about me.', 0],
    ['अलीकडे मला अधिक अस्वस्थ किंवा चिंताग्रस्त वाटत आहे / Lately, I have been feeling more nervous or tensed.', 0],
    ['कुटुंबासमोर भावना व्यक्त करताना मला अस्वस्थ वाटते / I do not feel comfortable in expressing my emotions in front of my family.', 0],
    ['मला शांत बसणे कठीण जाते / I find it difficult to stay still.', 0],
    ['मला माझ्या अभ्यासाचा सामना करता येत नाही / I can’t cope with my studies.', 0],
    ['एखादा प्रौढ व्यक्ती माझी शारीरिक इजा करेल अशी मला भीती वाटते / I am afraid that an adult will physically harm me.', 0],
    ['माझे कुटुंब माझ्याशी दुखावणारे शब्द बोलते / My family say hurtful things to me.', 0],
    ['भावना सांगताना मला शब्द सापडत नाहीत / I find myself at loss of words when talking about my feelings.', 0],
    ['माझ्या भावनांबद्दल मला स्पष्टता नाही / I am unclear about my feelings.', 0],
    ['माझे मित्रजण अनेकदा माझी थट्टा करतात / My peers often make fun of me.', 0]
  ]
};

// ---------- deterministic generator for IQ sample questions ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261211);
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// answer + distractors -> {options, correct}
function mcq(answer, distractorPool, fmt) {
  const f = fmt || (x => String(x));
  const set = [];
  for (const d of distractorPool) {
    if (d !== answer && !set.includes(d) && (typeof d !== 'number' || d > 0)) set.push(d);
    if (set.length === 3) break;
  }
  let extra = 1;
  while (set.length < 3) { const d = answer + extra * 7; if (!set.includes(d)) set.push(d); extra++; }
  const all = shuffle([answer, ...set]);
  return { options: all.map(f), correct: all.indexOf(answer) };
}

function seriesQ(kind) {
  let seq = [], ans;
  if (kind === 0) { const a = ri(2, 20), d = ri(2, 9); seq = [0, 1, 2, 3, 4].map(i => a + i * d); ans = a + 5 * d; }
  else if (kind === 1) { const a = ri(1, 4), r = ri(0, 1) ? 2 : 3; const n = r === 2 ? 5 : 4; seq = Array.from({ length: n }, (_, i) => a * Math.pow(r, i)); ans = a * Math.pow(r, n); }
  else if (kind === 2) { const k = ri(2, 7); seq = [0, 1, 2, 3].map(i => (k + i) * (k + i)); ans = (k + 4) * (k + 4); }
  else if (kind === 3) { const s = ri(3, 15), a = ri(2, 6), b = ri(7, 12); seq = [s]; for (let i = 0; i < 5; i++) seq.push(seq[i] + (i % 2 === 0 ? a : b)); ans = seq[5] + (5 % 2 === 0 ? a : b); }
  else if (kind === 4) { const s = ri(1, 12); seq = [s]; for (let i = 1; i <= 4; i++) seq.push(seq[i - 1] + i); ans = seq[4] + 5; }
  else { const a = ri(1, 4), b = ri(2, 6); seq = [a, b]; for (let i = 2; i < 6; i++) seq.push(seq[i - 1] + seq[i - 2]); ans = seq[5] + seq[4]; }
  const m = mcq(ans, [ans + 1, ans - 1, ans + 2, ans - 2, ans + 3, ans + 10]);
  return { text: `Find the next number in the series:  ${seq.join(', ')}, ?`, ...m };
}

function wordQ(t) {
  let text, ans, pool;
  switch (t) {
    case 0: { const k = ri(3, 9), m = ri(4, 12); text = `A box contains ${k * m} sweets. If they are shared equally among ${k} children, how many sweets does each child get?`; ans = m; break; }
    case 1: { const q = ri(8, 25), d = ri(4, 12); text = `A book has ${q * d} pages. Riya reads ${q} pages every day. In how many days will she finish the book?`; ans = d; break; }
    case 2: { const b = ri(10, 40), c = ri(20, 60), a = b + c + ri(15, 90); text = `Ravi has ₹${a}. He buys a pen for ₹${b} and a notebook for ₹${c}. How much money is left with him?`; ans = a - b - c; break; }
    case 3: { const h = ri(2, 6), v = ri(30, 80); text = `A bus travels ${h * v} km in ${h} hours at a constant speed. What is its speed in km per hour?`; ans = v; break; }
    case 4: { const x = ri(3, 12), n = ri(6, 15); text = `One pencil costs ₹${x}. What is the cost of ${n} pencils?`; ans = x * n; break; }
    case 5: { const p = [10, 20, 25, 50][ri(0, 3)], n = ri(2, 12) * 20; text = `What is ${p}% of ${n}?`; ans = n * p / 100; break; }
    case 6: { const a = ri(120, 480), s = a + ri(100, 400); text = `The sum of two numbers is ${s}. One of the numbers is ${a}. What is the other number?`; ans = s - a; break; }
    case 7: { const g = ri(12, 24), b = ri(14, 28); text = `A class has ${g} girls and ${b} boys. How many students are there in the class?`; ans = g + b; break; }
    case 8: { const c = ri(5, 15) * 6; text = `If a dozen bananas cost ₹${c}, what is the cost of 6 bananas?`; ans = c / 2; break; }
    case 9: { const l = ri(8, 20), b = ri(4, 7); text = `A rectangle is ${l} cm long and ${b} cm wide. What is its perimeter (in cm)?`; ans = 2 * (l + b); break; }
    case 10: { const s = ri(4, 14); text = `What is the area (in square cm) of a square whose side is ${s} cm?`; ans = s * s; break; }
    default: { const h = ri(14, 60); text = `Half of a number is ${h}. What is the number?`; ans = h * 2; }
  }
  pool = [ans + 1, ans - 1, ans + 2, ans - 2, ans + 5, ans + 10, ans - 5];
  return { text, ...mcq(ans, pool) };
}

function letterQ() {
  const L = i => String.fromCharCode(65 + i);
  const step = ri(2, 3), s = ri(0, 25 - 5 * step);
  const seq = [0, 1, 2, 3, 4].map(i => L(s + i * step));
  const ans = s + 5 * step;
  const pool = [ans + 1, ans - 1, ans + 2, ans - 2, ans + 3].filter(x => x >= 0 && x <= 25);
  const set = []; for (const d of pool) { if (d !== ans && !set.includes(d)) set.push(d); if (set.length === 3) break; }
  const all = shuffle([ans, ...set]);
  return { text: `Find the next letter in the series:  ${seq.join(', ')}, ?`, options: all.map(L), correct: all.indexOf(ans) };
}

function codeQ(word) {
  const v = [...word].reduce((t, ch) => t + ch.charCodeAt(0) - 64, 0);
  const m = mcq(v, [v + 1, v - 1, v + 2, v - 2, v + 4, v + 6]);
  return { text: `If A = 1, B = 2, C = 3 ... and so on, what is the value of the word "${word}" (sum of its letters)?`, ...m };
}

const HAND = [
  // analogies / odd one out
  ['Hand : Glove :: Foot : ?', ['Shoe', 'Cap', 'Ring', 'Belt'], 0],
  ['Bird : Nest :: Bee : ?', ['Hive', 'Web', 'Den', 'Burrow'], 0],
  ['Doctor : Hospital :: Teacher : ?', ['School', 'Court', 'Farm', 'Shop'], 0],
  ['Find the odd one out.', ['Apple', 'Mango', 'Potato', 'Banana'], 2],
  ['Find the odd one out.', ['Circle', 'Triangle', 'Square', 'Cube'], 3],
  ['Day : Night :: Light : ?', ['Lamp', 'Dark', 'Sun', 'Bright'], 1],
  ['Find the odd one out.', ['Delhi', 'Mumbai', 'Nashik', 'India'], 3],
  ['Pen : Write :: Knife : ?', ['Cut', 'Eat', 'Draw', 'Throw'], 0],
  ['Find the odd one out (numbers).', ['3', '5', '7', '9'], 3],
  ['Fish : Water :: Camel : ?', ['Forest', 'Desert', 'Snow', 'River'], 1],
  ['Find the odd one out.', ['Sparrow', 'Eagle', 'Bat', 'Parrot'], 2],
  ['Eye : See :: Ear : ?', ['Smell', 'Taste', 'Hear', 'Touch'], 2],
  // logic
  ['All cats are animals. Tom is a cat. Therefore, Tom is ...', ['An animal', 'A bird', 'A plant', 'Cannot say'], 0],
  ['Ravi is taller than Amit. Amit is taller than Sunil. Who is the shortest?', ['Ravi', 'Amit', 'Sunil', 'Cannot say'], 2],
  ['If today is Monday, what day will it be after 10 days?', ['Wednesday', 'Thursday', 'Friday', 'Saturday'], 1],
  ['What is the angle between the hour hand and the minute hand at 3:00?', ['60°', '90°', '120°', '180°'], 1],
  ['How many days are there in a leap year?', ['364', '365', '366', '367'], 2],
  ['If 5 pens cost ₹50, what will 8 pens cost?', ['₹60', '₹70', '₹80', '₹90'], 2],
  ['Which is heavier: 1 kg of cotton or 1 kg of iron?', ['Cotton', 'Iron', 'Both are equal', 'Cannot say'], 2],
  ['Pointing to a girl, Raj said, "She is the daughter of my mother\'s only son." How is the girl related to Raj?', ['Sister', 'Daughter', 'Cousin', 'Niece'], 1]
];

function buildSeedQuestions() {
  const out = [];
  let n = 0;
  const id = () => 'q' + (++n).toString().padStart(4, '0');

  // Neuro Care Test: PDF assessment statements
  for (const [domain, list] of Object.entries(NEURO)) {
    for (const [text, pos] of list) {
      out.push({ id: id(), test: 'neuro', text, options: FREQ.slice(), weights: (pos ? W_POS : W_NEG).slice(), correct: null, domain });
    }
  }

  // IQ Test: 12 analogies + 8 logic + 16 series + 12 word problems + 4 letters + 4 coding = 56
  const iq = [];
  for (const [text, options, correct] of HAND) iq.push({ text, options, correct });
  [0, 1, 2, 3, 4, 5, 0, 2, 3, 4, 1, 5, 0, 3, 4, 2].forEach(k => iq.push(seriesQ(k)));
  for (let t = 0; t < 12; t++) iq.push(wordQ(t));
  for (let i = 0; i < 4; i++) iq.push(letterQ());
  ['CAB', 'BAD', 'FACE', 'BEAD'].forEach(w => iq.push(codeQ(w)));
  for (const q of iq) out.push({ id: id(), test: 'iq', text: q.text, options: q.options, correct: q.correct, weights: null, domain: null });
  return out;
}

module.exports = { buildSeedQuestions, DOMAINS };
