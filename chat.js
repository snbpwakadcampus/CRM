// "Ask Yash InfoTech" chatbot — English, हिंदी and मराठी.
// Answers only from facts the portal is sure of (programmes, fees, contacts) plus the admission process
// this CRM actually runs. Anything uncertain is handed to a counsellor instead of being invented.
const { LEVELS, FEE_TABLE, feeYear } = require('./courses');
const tenant = require('./tenant');

const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
const fmtPh = (p) => `+91 ${String(p).slice(0, 5)} ${String(p).slice(5)}`;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const LANGS = ['en', 'hi', 'mr'];

// ---------- language detection ----------
const DEV = /[ऀ-ॿ]/;
const MR_DEV = /(आहे|आहेत|काय|किती|कसा|कसे|कशी|कुठे|मला|आणि|हवा|हवी|पाहिजे|करावा|करायचा|सांगा|तुमच|आम्ही|घ्यायचा|अभ्यासक्रम|कागदपत्र|वसतिगृह|शिष्यवृत्ती)/g;
const HI_DEV = /(है|हैं|क्या|कितनी|कितना|कैसे|कहाँ|कहां|मुझे|चाहिए|बताइए|बताओ|और|आप|हम|छात्रवृत्ति|दस्तावेज|कोर्स)/g;
const MR_LAT = /\b(aahe|ahe|ahet|kay|kiti|kasa|kase|kashi|kuthe|mala|pahije|sanga|hava|havi|karaycha)\b/g;
const HI_LAT = /\b(hai|hain|kya|kitni|kitna|kaise|kahan|mujhe|chahiye|batao|bataiye|milega|milegi)\b/g;
function detect(q, cur) {
  const n = (re) => (q.match(re) || []).length;
  if (DEV.test(q)) { const m = n(MR_DEV), h = n(HI_DEV); return m > h ? 'mr' : h > m ? 'hi' : (cur === 'mr' ? 'mr' : 'hi'); }
  const m = n(MR_LAT), h = n(HI_LAT);
  if (m > h) return 'mr'; if (h > m) return 'hi';
  return cur;
}

// ---------- intents (keywords in English, Hinglish/Marathi in Latin script, and Devanagari) ----------
const I = (en, dev) => new RegExp(`(${en})` + (dev ? `|(${dev})` : ''), 'i');
const INTENTS = [
  ['callback', I('call ?back|call me|callback|phone me', 'कॉल बॅक|कॉल बैक|कॉलबॅक|फोन करा|कॉल करें|कॉल करा')],
  ['greet', /^(hi+|hello|hey|hii+|namaste|namaskar|good (morning|afternoon|evening)|नमस्ते|नमस्कार|हॅलो|हेलो)[\s!.।]*$/i],
  ['thanks', /^(thanks?|thank you|thx|ok(ay)?|great|nice|super|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया|ठीक है|ठीक आहे|छान)[\s!.।]*$/i],
  ['privacy', I('privacy|my data|data safe|secure|safe\\b', 'सुरक्षित|गोपनीय|डेटा')],
  ['status', I('status|reference|ref ?no|track|my application', 'स्थिती|स्थिति|रेफरन्स|रेफरेंस|संदर्भ')],
  ['scholarship', I('scholar|discount|concession|waiver|shishyavrutti|chhatravritti', 'शिष्यवृत्ती|छात्रवृत्ति|स्कॉलरशिप|सवलत|छूट')],
  ['hostel', I('hostel|room|stay|mess|accommodation|vasatigruh', 'वसतिगृह|हॉस्टेल|हॉस्टल|छात्रावास|राहण्याची|मेस')],
  ['payment', I('\\bpay|payment|upi|emi|instal|hapta|kisht|receipt', 'भुगतान|पेमेंट|हप्ता|हप्ते|किस्त|पावती|रसीद|भरावी|भरायची')],
  ['fees', I('fee|fees|cost|charge|price|tuition|kitna|kitni|kiti|shulk|\\bfis\\b', 'फी|फीस|शुल्क|खर्च|पैसे')],
  ['documents', I('document|certificate|marksheet|mark sheet|papers|kagadpatra|kagdapatra|dastavej', 'कागदपत्र|दस्तावेज|प्रमाणपत्र|मार्कशीट|गुणपत्रिका')],
  ['eligibility', I('eligib|criteria|qualif|percent|minimum marks|patrata|yogyata', 'पात्रता|योग्यता|टक्के|प्रतिशत')],
  ['placement', I('placement|job|package|internship|salary|naukri|nokri', 'प्लेसमेंट|नोकरी|नौकरी|इंटर्नशिप|पगार')],
  ['dates', I('last date|deadline|when (do|does|will)|start date|kab tak|kadhi', 'अंतिम तारीख|शेवटची तारीख|कब तक|कधीपर्यंत|कधी सुरू|तारीख')],
  ['programmes', I('program|course|branch|degree|offer|kaunse|konte|abhyaskram|specialis|specializ', 'अभ्यासक्रम|कोर्स|पाठ्यक्रम|शाखा|डिग्री|प्रोग्राम|पदवी')],
  ['apply', I('apply|admission|process|form|register|enrol|kaise le|kasa ghya|pravesh|dakhila|arj|avedan', 'प्रवेश|दाखिला|दाखला|अर्ज|आवेदन|प्रक्रिया|एडमिशन|ॲडमिशन')],
  ['location', I('where|location|address|reach|map|campus|kahan|kuthe', 'कहाँ|कहां|कुठे|पत्ता|पता|ठिकाण|कैंपस|कॅम्पस')],
  ['contact', I('contact|phone|number|call|email|mobile|whatsapp|sampark', 'संपर्क|नंबर|फोन|ईमेल|मोबाइल')],
  ['about', I('who are you|about|yash|company|what is this', 'कौन|कोण|बारे में|बद्दल|माहिती')],
];

// Devanagari programme names → catalogue names, so "बीसीए फी किती" finds BCA.
const PROG_DEV = [[/बी\.?\s?टेक|बीटेक/g, 'B.Tech'], [/एम\.?\s?टेक|एमटेक/g, 'M.Tech'], [/बीसीए|बी\.सी\.ए/g, 'BCA'], [/बीबीए|बी\.बी\.ए/g, 'BBA'], [/एमबीए|एम\.बी\.ए/g, 'MBA'],
  [/एमसीए|एम\.सी\.ए/g, 'MCA'], [/बीएससी|बी\.एस्सी|बीएस्सी/g, 'B.Sc'], [/एमएससी|एमएस्सी/g, 'M.Sc'], [/बी\.?\s?डेस|बीडिझाइन|डिझाइन|डिजाइन/g, 'B.Des'], [/एलएलबी|कायदा|लॉ\b|कानून/g, 'Law'], [/एलएलएम/g, 'LLM'], [/हॉटेल|होटल/g, 'hotel']];
const toLatin = (q) => PROG_DEV.reduce((s, [re, v]) => s.replace(re, ` ${v} `), q);

// ---------- answers ----------
const T = {
  en: {
    chips: ['Programmes', 'Fees', 'How to apply', 'Eligibility', 'Documents', 'Scholarship', 'Hostel', 'Contact', 'Request a call back'],
    greet: 'Hello! 👋 Welcome to **{name}**. I can help with programmes, fees, eligibility, documents and the admission process.',
    progHead: '**{name}** offers:', progFoot: 'Ask “BCA fees” (or any programme) to see the fee.',
    feeHead: 'Annual tuition fees ({yr}):', feeFoot: 'Hostel, exam and other charges are extra. The admissions team will confirm the full fee and any scholarship.',
    feeFrom: 'Annual tuition fees ({yr}) start from:', feeAsk: 'Ask e.g. “B.Tech fees” for each specialisation.',
    eligibility: '**General eligibility** (the admission team confirms the final rules):\n• **UG (B.Tech, BBA, BCA, B.Sc…)**: Class 12 / HSC passed or appearing.\n• **B.Tech**: Class 12 with Physics & Maths; an entrance score (MHT-CET / JEE) helps.\n• **PG (MBA, MCA, M.Tech…)**: a bachelor\'s degree; entrance score where applicable.\n\nShare your marks with a counsellor for an exact answer.',
    documents: '**Keep these ready** 📄\n• Class 10 & 12 mark sheets (degree mark sheets for PG)\n• School / college leaving certificate\n• Aadhaar card\n• Passport-size photo & signature\n• Entrance scorecard (if any)\n• Caste / category certificate (if applicable)\n\nYou upload them in the online admission form.',
    apply: '**Admission in 5 easy steps** 🎓\n1️⃣ Fill the enquiry form on this page\n2️⃣ A counsellor calls you and answers your questions\n3️⃣ You get your online admission form link\n4️⃣ Fill details, upload documents, pay the fee online\n5️⃣ Fee verified → you\'re admitted, with a receipt ✅',
    payment: '**Paying the fee** 💳\nPay safely online by UPI or bank transfer from your admission form link — or at the campus. Once the team verifies it, you get a receipt instantly.\n\nAsk your counsellor about instalment options.',
    scholarship: '🎖️ Scholarships and fee concessions depend on merit, category and the college\'s current schemes. Fill the enquiry form and the counsellor will tell you what you qualify for.',
    hostel: '🏠 Hostel and mess facilities are available on request; charges are separate from tuition. The counsellor will share room options and fees.',
    placement: '💼 Placement support, internships and training are part of the programmes. Ask the counsellor for the latest placement record of your programme.',
    status: '🔎 Keep your **reference number** (for example YIT-26-00012) — it appears right after you submit the enquiry. Share it with your counsellor, or call us, to know your application status.',
    dates: '📅 Admissions are **open now**. Seats are limited, so enquire early — the counsellor will share the exact dates.',
    privacy: '🔒 Your details are encrypted and used only for your admission. Only the admission team can see them.',
    aboutMain: '**Yash InfoTech Pvt. Ltd., Pune** helps students choose the right college and course — free admission counselling, research & publication support, and smart tech solutions for institutes.',
    aboutCollege: '**{name}** — {addr}. Ask me about programmes, fees or the admission process.',
    callback: 'Sure! 📞 Fill the short enquiry form on this page with your mobile number and a counsellor will call you back. Taking you there…',
    contact: '**Contact us** 📞\n{contacts}', email: '• **Email:** {email}',
    thanks: 'You\'re welcome! All the best for your admission 🎓',
    fallback: 'I don\'t have that detail yet. 🙏{more}', more: '\n\nFor anything else, please call:\n{contacts}{mail}', moreMail: '\nor email **{email}**',
  },
  hi: {
    chips: ['कोर्स', 'फीस', 'आवेदन कैसे करें', 'पात्रता', 'दस्तावेज़', 'छात्रवृत्ति', 'हॉस्टल', 'संपर्क', 'कॉल बैक चाहिए'],
    greet: 'नमस्ते! 👋 **{name}** में आपका स्वागत है। कोर्स, फीस, पात्रता, दस्तावेज़ और प्रवेश प्रक्रिया के बारे में मैं आपकी मदद के लिए यहाँ हूँ।',
    progHead: '**{name}** में ये कोर्स उपलब्ध हैं:', progFoot: 'किसी कोर्स की फीस जानने के लिए लिखें, जैसे “BCA फीस”।',
    feeHead: 'वार्षिक ट्यूशन फीस ({yr}):', feeFoot: 'हॉस्टल, परीक्षा और अन्य शुल्क अलग हैं। पूरी फीस और छात्रवृत्ति की पुष्टि प्रवेश टीम करेगी।',
    feeFrom: 'वार्षिक ट्यूशन फीस ({yr}) — शुरुआत:', feeAsk: 'हर ब्रांच की फीस के लिए लिखें, जैसे “B.Tech फीस”।',
    eligibility: '**सामान्य पात्रता** (अंतिम नियम प्रवेश टीम बताएगी):\n• **UG (B.Tech, BBA, BCA, B.Sc…)**: 12वीं / HSC उत्तीर्ण या परीक्षा दे रहे हों।\n• **B.Tech**: 12वीं में भौतिकी और गणित; प्रवेश परीक्षा (MHT-CET / JEE) का स्कोर मददगार है।\n• **PG (MBA, MCA, M.Tech…)**: स्नातक डिग्री; लागू हो तो प्रवेश परीक्षा स्कोर।\n\nसटीक जानकारी के लिए अपने अंक काउंसलर को बताएँ।',
    documents: '**ये दस्तावेज़ तैयार रखें** 📄\n• 10वीं और 12वीं की मार्कशीट (PG के लिए डिग्री मार्कशीट भी)\n• स्कूल / कॉलेज छोड़ने का प्रमाणपत्र\n• आधार कार्ड\n• पासपोर्ट साइज़ फोटो और हस्ताक्षर\n• प्रवेश परीक्षा स्कोरकार्ड (यदि हो)\n• जाति / श्रेणी प्रमाणपत्र (यदि लागू हो)\n\nये सब ऑनलाइन प्रवेश फॉर्म में अपलोड करने होते हैं।',
    apply: '**5 आसान चरणों में प्रवेश** 🎓\n1️⃣ इस पेज पर पूछताछ फॉर्म भरें\n2️⃣ काउंसलर आपको कॉल करके सवालों के जवाब देंगे\n3️⃣ आपको ऑनलाइन प्रवेश फॉर्म की लिंक मिलेगी\n4️⃣ जानकारी भरें, दस्तावेज़ अपलोड करें, फीस ऑनलाइन भरें\n5️⃣ फीस सत्यापित → प्रवेश पक्का, रसीद के साथ ✅',
    payment: '**फीस भुगतान** 💳\nअपने प्रवेश फॉर्म की लिंक से UPI या बैंक ट्रांसफर द्वारा सुरक्षित ऑनलाइन भुगतान करें — या कैंपस में जमा करें। टीम के सत्यापन के बाद तुरंत रसीद मिलती है।\n\nकिस्तों के विकल्प के बारे में काउंसलर से पूछें।',
    scholarship: '🎖️ छात्रवृत्ति और फीस में छूट मेरिट, श्रेणी और कॉलेज की मौजूदा योजनाओं पर निर्भर करती है। पूछताछ फॉर्म भरें — काउंसलर बताएँगे कि आप किसके पात्र हैं।',
    hostel: '🏠 हॉस्टल और मेस की सुविधा अनुरोध पर उपलब्ध है; इसका शुल्क ट्यूशन फीस से अलग है। काउंसलर कमरे के विकल्प और फीस बताएँगे।',
    placement: '💼 प्लेसमेंट सहायता, इंटर्नशिप और प्रशिक्षण कोर्स का हिस्सा हैं। अपने कोर्स का ताज़ा प्लेसमेंट रिकॉर्ड काउंसलर से पूछें।',
    status: '🔎 अपना **रेफरेंस नंबर** (जैसे YIT-26-00012) संभालकर रखें — यह पूछताछ जमा करते ही दिखता है। आवेदन की स्थिति जानने के लिए इसे काउंसलर को बताएँ या हमें कॉल करें।',
    dates: '📅 प्रवेश **अभी खुले हैं**। सीटें सीमित हैं, इसलिए जल्दी पूछताछ करें — सटीक तारीखें काउंसलर बताएँगे।',
    privacy: '🔒 आपकी जानकारी एन्क्रिप्ट करके रखी जाती है और केवल आपके प्रवेश के लिए उपयोग होती है। इसे केवल प्रवेश टीम देख सकती है।',
    aboutMain: '**Yash InfoTech Pvt. Ltd., पुणे** छात्रों को सही कॉलेज और कोर्स चुनने में मदद करता है — मुफ़्त प्रवेश परामर्श, रिसर्च और पब्लिकेशन सहायता, और संस्थानों के लिए स्मार्ट टेक समाधान।',
    aboutCollege: '**{name}** — {addr}। कोर्स, फीस या प्रवेश प्रक्रिया के बारे में पूछें।',
    callback: 'ज़रूर! 📞 इस पेज पर छोटा पूछताछ फॉर्म अपने मोबाइल नंबर के साथ भरें, काउंसलर आपको कॉल करेंगे। आपको वहाँ ले जा रहे हैं…',
    contact: '**संपर्क करें** 📞\n{contacts}', email: '• **ईमेल:** {email}',
    thanks: 'आपका स्वागत है! प्रवेश के लिए शुभकामनाएँ 🎓',
    fallback: 'इसकी जानकारी अभी मेरे पास नहीं है। 🙏{more}', more: '\n\nअधिक जानकारी के लिए कॉल करें:\n{contacts}{mail}', moreMail: '\nया ईमेल करें **{email}**',
  },
  mr: {
    chips: ['अभ्यासक्रम', 'फी', 'अर्ज कसा करावा', 'पात्रता', 'कागदपत्रे', 'शिष्यवृत्ती', 'वसतिगृह', 'संपर्क', 'कॉल बॅक हवा'],
    greet: 'नमस्कार! 👋 **{name}** मध्ये आपले स्वागत आहे. अभ्यासक्रम, फी, पात्रता, कागदपत्रे आणि प्रवेश प्रक्रियेबद्दल मी तुम्हाला मदत करेन.',
    progHead: '**{name}** मध्ये हे अभ्यासक्रम उपलब्ध आहेत:', progFoot: 'एखाद्या अभ्यासक्रमाची फी पाहण्यासाठी लिहा, उदा. “BCA फी”.',
    feeHead: 'वार्षिक शिक्षण शुल्क ({yr}):', feeFoot: 'वसतिगृह, परीक्षा व इतर शुल्क वेगळे आहे. संपूर्ण फी व शिष्यवृत्तीची खात्री प्रवेश टीम करेल.',
    feeFrom: 'वार्षिक शिक्षण शुल्क ({yr}) — सुरुवात:', feeAsk: 'प्रत्येक शाखेची फी पाहण्यासाठी लिहा, उदा. “B.Tech फी”.',
    eligibility: '**सर्वसाधारण पात्रता** (अंतिम नियम प्रवेश टीम सांगेल):\n• **UG (B.Tech, BBA, BCA, B.Sc…)**: १२वी / HSC उत्तीर्ण किंवा परीक्षा देत असलेले.\n• **B.Tech**: १२वीमध्ये भौतिकशास्त्र व गणित; प्रवेश परीक्षेचा (MHT-CET / JEE) स्कोअर उपयोगी.\n• **PG (MBA, MCA, M.Tech…)**: पदवी; लागू असल्यास प्रवेश परीक्षेचा स्कोअर.\n\nअचूक माहितीसाठी तुमचे गुण काउन्सिलरला सांगा.',
    documents: '**ही कागदपत्रे तयार ठेवा** 📄\n• १०वी व १२वीची गुणपत्रिका (PG साठी पदवीची गुणपत्रिकाही)\n• शाळा / महाविद्यालय सोडल्याचा दाखला\n• आधार कार्ड\n• पासपोर्ट आकाराचा फोटो व सही\n• प्रवेश परीक्षेचे स्कोअरकार्ड (असल्यास)\n• जात / प्रवर्ग प्रमाणपत्र (लागू असल्यास)\n\nही सर्व ऑनलाइन प्रवेश अर्जात अपलोड करायची असतात.',
    apply: '**५ सोप्या टप्प्यांत प्रवेश** 🎓\n1️⃣ या पेजवरील चौकशी फॉर्म भरा\n2️⃣ काउन्सिलर तुम्हाला कॉल करून शंकांचे निरसन करतील\n3️⃣ तुम्हाला ऑनलाइन प्रवेश अर्जाची लिंक मिळेल\n4️⃣ माहिती भरा, कागदपत्रे अपलोड करा, फी ऑनलाइन भरा\n5️⃣ फी पडताळणी → प्रवेश निश्चित, पावतीसह ✅',
    payment: '**फी भरणे** 💳\nप्रवेश अर्जाच्या लिंकवरून UPI किंवा बँक ट्रान्सफरद्वारे सुरक्षितपणे ऑनलाइन फी भरा — किंवा कॅम्पसवर भरा. टीमने पडताळणी केल्यावर लगेच पावती मिळते.\n\nहप्त्यांच्या पर्यायांबद्दल काउन्सिलरला विचारा.',
    scholarship: '🎖️ शिष्यवृत्ती व फी सवलत गुणवत्ता, प्रवर्ग आणि महाविद्यालयाच्या सध्याच्या योजनांवर अवलंबून असते. चौकशी फॉर्म भरा — तुम्ही कशासाठी पात्र आहात ते काउन्सिलर सांगतील.',
    hostel: '🏠 वसतिगृह व मेसची सुविधा मागणीनुसार उपलब्ध आहे; त्याचे शुल्क शिक्षण शुल्कापेक्षा वेगळे आहे. खोलीचे पर्याय व फी काउन्सिलर सांगतील.',
    placement: '💼 प्लेसमेंट सहाय्य, इंटर्नशिप व प्रशिक्षण अभ्यासक्रमाचा भाग आहेत. तुमच्या अभ्यासक्रमाचा अलीकडील प्लेसमेंट रेकॉर्ड काउन्सिलरला विचारा.',
    status: '🔎 तुमचा **रेफरन्स नंबर** (उदा. YIT-26-00012) जपून ठेवा — चौकशी सबमिट करताच तो दिसतो. अर्जाची स्थिती जाणून घेण्यासाठी तो काउन्सिलरला सांगा किंवा आम्हाला कॉल करा.',
    dates: '📅 प्रवेश **सध्या सुरू आहेत**. जागा मर्यादित आहेत, त्यामुळे लवकर चौकशी करा — नेमक्या तारखा काउन्सिलर सांगतील.',
    privacy: '🔒 तुमची माहिती एन्क्रिप्ट करून सुरक्षित ठेवली जाते आणि फक्त तुमच्या प्रवेशासाठी वापरली जाते. ती फक्त प्रवेश टीम पाहू शकते.',
    aboutMain: '**Yash InfoTech Pvt. Ltd., पुणे** विद्यार्थ्यांना योग्य महाविद्यालय व अभ्यासक्रम निवडण्यास मदत करते — मोफत प्रवेश समुपदेशन, संशोधन व प्रकाशन सहाय्य, आणि संस्थांसाठी स्मार्ट टेक सोल्यूशन्स.',
    aboutCollege: '**{name}** — {addr}. अभ्यासक्रम, फी किंवा प्रवेश प्रक्रियेबद्दल विचारा.',
    callback: 'नक्कीच! 📞 या पेजवरील छोटा चौकशी फॉर्म तुमच्या मोबाइल नंबरसह भरा, काउन्सिलर तुम्हाला कॉल करतील. तुम्हाला तिथे नेत आहोत…',
    contact: '**संपर्क** 📞\n{contacts}', email: '• **ईमेल:** {email}',
    thanks: 'धन्यवाद! प्रवेशासाठी शुभेच्छा 🎓',
    fallback: 'याबद्दलची माहिती सध्या माझ्याकडे नाही. 🙏{more}', more: '\n\nअधिक माहितीसाठी कॉल करा:\n{contacts}{mail}', moreMail: '\nकिंवा ईमेल करा **{email}**',
  },
};

function feeReply(q, L) {
  const words = (x) => String(x).toLowerCase().replace(/\./g, '').replace(/\((honours|hons)\)|admin|mgmt|&/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const qq = ` ${words(q)} `, qc = qq.replace(/ /g, '');
  const progs = [...new Set(FEE_TABLE.map((r) => r.programme))].filter((p) => { const k = words(p); return qq.includes(` ${k} `) || (k.length > 4 && qc.includes(k.replace(/ /g, ''))) || (k === 'law' && /\b(llb|law)\b/.test(qq)) || (/hospitality|tourism/.test(k) && /\b(hotel|hospitality|tourism|culinary)\b/.test(qq)) || (k === 'ma psychology' && /\bma\b.*psycholog/.test(qq)); })
    .filter((p, _, all) => !(all.some((x) => /hospitality/i.test(x)) && /^B\.Sc$|^M\.Sc Physics$/.test(p) && /\b(hotel|hospitality|tourism)\b/.test(qq)));
  const yr = feeYear();
  const rows = progs.length ? FEE_TABLE.filter((r) => progs.includes(r.programme)) : [];
  if (rows.length) return fill(L.feeHead, { yr }) + '\n' + rows.map((r) => `• ${r.programme}${r.branch ? ' – ' + r.branch : ''}: **${inr(r.fee)}**`).join('\n') + '\n\n' + L.feeFoot;
  const by = {}; FEE_TABLE.forEach((r) => { (by[r.programme] = by[r.programme] || []).push(r.fee); });
  if (!Object.keys(by).length) return L.fallback.replace('{more}', '');
  return fill(L.feeFrom, { yr }) + '\n' + Object.entries(by).map(([p, f]) => `• ${p}: ${Math.min(...f) === Math.max(...f) ? inr(f[0]) : inr(Math.min(...f)) + ' – ' + inr(Math.max(...f))}`).join('\n') + '\n\n' + L.feeAsk;
}

const STOP = new Set('the and for are you your what how when where which who with from this that have has can will about tell please give any there their our was were does did is it in on of to a an at by be or me my we us i do not no yes info information details detail'.split(' '));
function knowledgeReply(q, t) {
  const kn = String(t.knowledge || ''); if (!kn) return '';
  const words = [...new Set(String(q).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)))];
  if (!words.length) return '';
  const passages = kn.split('\n').flatMap((l) => (l.length > 260 ? l.match(/.{1,240}(\s|$)/g) || [l] : [l])).map((s) => s.trim()).filter((s) => s.length > 30);
  const scored = passages.map((p) => { const pl = p.toLowerCase(); return { p, s: words.filter((w) => pl.includes(w)).length }; }).filter((x) => x.s >= Math.min(2, words.length)).sort((a, b) => b.s - a.s).slice(0, 2);
  return scored.length ? scored.map((x) => '• ' + x.p).join('\n') : '';
}

function answer(text, opts = {}) {
  const t = tenant.cur();
  const raw = String(text || '').trim().slice(0, 500);
  const pick = LANGS.includes(opts.lang) ? opts.lang : 'en';
  const lang = detect(raw, pick);
  const L = T[lang];
  const q = toLatin(raw.replace(/़/g, ''));          // drop nukta so दस्तावेज़ = दस्तावेज
  const contacts = (t.contacts || []).map((c) => `• **${c.name}:** ${fmtPh(c.phone || t.phone)}`).join('\n') || (t.phone ? `• ${fmtPh(t.phone)}` : '');
  const v = { name: t.name, addr: t.address || t.city || t.name, email: t.email || '', contacts };
  const more = fill(L.more, { contacts, mail: t.email ? fill(L.moreMail, v) : '' });
  const intent = (INTENTS.find(([, re]) => re.test(q)) || ['fallback'])[0];
  let reply;
  switch (intent) {
    case 'fees': reply = feeReply(q, L); break;
    case 'programmes': reply = fill(L.progHead, v) + '\n' + ['UG', 'PG'].map((lv) => (LEVELS[lv] || []).length ? `**${lv}:** ${LEVELS[lv].map((p) => p.name).join(', ')}` : '').filter(Boolean).join('\n') + '\n\n' + L.progFoot; break;
    case 'contact': reply = fill(L.contact, v) + (t.email ? '\n' + fill(L.email, v) : ''); break;
    case 'location': reply = `📍 ${v.addr}` + (t.email || contacts ? '\n\n' + fill(L.contact, v) : ''); break;
    case 'about': reply = t.isDefault ? L.aboutMain : fill(L.aboutCollege, v); break;
    case 'fallback': { const kr = knowledgeReply(q, t); reply = kr ? `${kr}${t.website ? '\n\n🌐 ' + t.website : ''}` : fill(L.fallback, { more }); break; }
    default: reply = fill(L[intent], v);
  }
  return { reply, intent, lang, chips: L.chips, action: intent === 'callback' ? 'callback' : undefined };
}

function welcome(lang) { const t = tenant.cur(); const L = T[LANGS.includes(lang) ? lang : 'en']; return { reply: fill(L.greet, { name: t.name }), chips: L.chips }; }

const CHIPS = T.en.chips;
module.exports = { answer, welcome, CHIPS, detect };
