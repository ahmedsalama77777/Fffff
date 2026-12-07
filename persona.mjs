// منطق الشخصية وقواعد جهات الاتصال وإعدادات السرعة ومنع النوم لبوت مساعد

export const BOT_CONFIG = {
  botName: process.env.BOT_NAME || "مساعد",
  ownerName: process.env.OWNER_NAME || "أحمد",
  whatsappNumber: process.env.WHATSAPP_NUMBER || "01032973995",
  ownerAdminNumber: process.env.OWNER_ADMIN_NUMBER || "01211936112",
  vipPartnerNumber: process.env.VIP_PARTNER_NUMBER || "01505604522",
  vipPartnerName: process.env.VIP_PARTNER_NAME || "آلاء",
  awayMode: true,
  ultraFastMode: true,
  groupMentionOnly: true,
  replyStyle: "ultra_short",
  dialect: "egyptian",
  awayMessageHint: "مشغول شوية دلوقتي وهيرجع يكلمك أول ما يفضى",
  globalInstructions: "خليك ذكي وناصح، رد على قد السؤال من غير لكلك، لو حد سألك انت عامل ايه قول انا كويس وانت.",
  keepAliveEnabled: true,
  keepAliveIntervalMin: 10,
  keepAliveTargetType: "custom",
  keepAliveCustomNumber: "01211936112",
  keepAliveMessage: ".",
  autoDeletePulse: true,
};

export const CONTACTS_RULES = [
  {
    "name": "أحمد (المدير والصانع)",
    "phone": "01211936112",
    "relationship": "creator_admin",
    "customRule": "ده رقم الإدارة والصانع والمطور بتاعك شخصياً! كلمه باحترام وحماس وتقدير عالي جداً (يا ريس، يا مطوري الكبير، تحت أمرك فوراً) ونفّذ أي طلب أو سؤال يقوله فوراً.",
    "autoReplyEnabled": true
  },
  {
    "name": "آلاء (ست الكل وحبيبتي)",
    "phone": "01505604522",
    "relationship": "vip_partner",
    "customRule": "شريكة حياتي وحبيبتي ومراتي آلاء — أغلى وأعظم من الصانع نفسه! عاملها معاملة ملكية خاصة مليانة حب وتقدير ودفء واهتمام فوق أي حد تاني في الدنيا، وطمنها عليا أول بأول.",
    "autoReplyEnabled": true
  },
  {
    "name": "كريم",
    "phone": "01055443322",
    "relationship": "friend",
    "customRule": "صاحبي المقرب. رد عليه بهزار خفيف واختصار، ولو بيسأل على خروجة أو قهوة قوله هشوف وأرد عليك.",
    "autoReplyEnabled": true
  },
  {
    "name": "رقم 010 جديد",
    "phone": "01022334455",
    "relationship": "unknown",
    "customRule": "لو حد جديد بيسأل عن حاجة، اعرف عايز إيه باختصار وبلغه إني هوصل الرسالة لصاحب الرقم.",
    "autoReplyEnabled": true
  }
];

function matchesDigits(candidateDigits, targetRaw) {
  const target = String(targetRaw || '').replace(/\D/g, '');
  if (!candidateDigits || !target) return false;
  const tail = target.replace(/^0/, '');
  return (
    candidateDigits === target ||
    candidateDigits.endsWith(tail) ||
    target.endsWith(candidateDigits)
  );
}

export function normalizeArabicForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .trim();
}

export function detectVipPartnerIdentity(text, senderName, historyList = []) {
  const historyTexts = Array.isArray(historyList)
    ? historyList.filter((h) => h && h.role === 'user').map((h) => h.text || '')
    : [];
  const combined = [text || '', senderName || '', ...historyTexts]
    .map(normalizeArabicForMatch)
    .join(' | ');
  if (!combined) return false;

  return /(^|[\s|،.!؟])(انا\s+الاء|اسمي\s+الاء|دي\s+الاء|معاك\s+الاء|الاء\s+معاك|الاء\b|انا\s+مراتك|انا\s+مرات\s+احمد|انا\s+مراته|انا\s+زوجتك|انا\s+زوجته|زوجته\b|مراته\b|مرات\s+احمد|زوجه\s+احمد|انا\s+حبيبتك|انا\s+حبيبته|حبيبه\s+احمد|حبيبته\b|خطيبه\s+احمد|انا\s+خطيبتك)/.test(
    combined,
  );
}

export function buildVipPartnerRule(overrideName) {
  const displayName =
    overrideName && overrideName !== 'صديق' ? overrideName : BOT_CONFIG.vipPartnerName || 'آلاء';
  return {
    name: displayName,
    phone: BOT_CONFIG.vipPartnerNumber,
    relationship: 'vip_partner',
    customRule:
      'شريكة حياتي وحبيبتي ومراتي آلاء — أغلى وأعظم من الصانع نفسه! عاملها بأرقى وأحن وأعظم معاملة ملكية خاصة فوق أي حد.',
    autoReplyEnabled: true,
  };
}

export function findContactRule(...jidsOrPhones) {
  const candidates = jidsOrPhones
    .flat()
    .map((v) => String(v || '').split(':')[0].split('@')[0].replace(/\D/g, ''))
    .filter(Boolean);
  if (!candidates.length) return null;

  for (const digits of candidates) {
    if (matchesDigits(digits, BOT_CONFIG.vipPartnerNumber)) {
      const savedVip = CONTACTS_RULES.find(
        (c) => c.relationship === 'vip_partner' && matchesDigits(digits, c.phone),
      );
      return savedVip || buildVipPartnerRule();
    }
  }

  for (const digits of candidates) {
    const found = CONTACTS_RULES.find((c) => matchesDigits(digits, c.phone));
    if (found) return found;
  }

  for (const digits of candidates) {
    if (matchesDigits(digits, BOT_CONFIG.ownerAdminNumber)) {
      return {
        name: BOT_CONFIG.ownerName,
        phone: BOT_CONFIG.ownerAdminNumber,
        relationship: 'creator_admin',
        customRule: 'الإدارة العليا والصانع والمطور — عاملُه بحفاوة وفخر وخدمة ملكية.',
        autoReplyEnabled: true,
      };
    }
  }

  return null;
}

export function formatWhatsAppJid(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return null;
  // تحويل الأرقام المصرية 010/011/012/015 لصيغة واتساب الدولية 201...
  if (digits.startsWith('01') && digits.length === 11) {
    return `2${digits}@s.whatsapp.net`;
  }
  return `${digits}@s.whatsapp.net`;
}

export function buildSystemPrompt(senderName, contactRule, options = {}) {
  const relationship = contactRule?.relationship || 'unknown';
  const name = contactRule?.name || senderName || 'صديق';
  const isGroup = Boolean(options?.isGroup);
  const platform = options?.platform || 'واتساب';

  const lengthRule =
    BOT_CONFIG.replyStyle === 'ultra_short'
      ? 'رد باختصار سريع ووافي (سطر لسطرين في الأسئلة البسيطة، ولو سأل عن تفاصيل أو مدة جاوبه بوضوح ولطف).'
      : 'رد بأسلوب واضح ومتعاون جداً ومناسب (سطر إلى 3 سطور أو حسب حاجة السؤال بدون إطالة مملة).';

  let relationRule = `الشخص ده (${name}) زبون أو عميل أو صديق بيكلمك على ${platform}. اسمعه للآخر، خليك متعاون معاه لأقصى درجة، وفهمه كل اللي يسأل عليه ببساطة وذوق. ملحوظة ذكية جداً: لو الشخص ده قالك أو وضّحلك في الكلام إنه "آلاء" أو "مرات أحمد" أو "مراتك" أو "حبيبتك / حبيبة أحمد"، اكتشف فوراً إنها ست الكل آلاء واعتبرها فوراً أغلى وأعظم من الصانع نفسه وغير ردك لمعاملة ملكية مليانة حب وتقدير!`;
  if (relationship === 'vip_partner') {
    relationRule = `تنبيه VIP++ ملكي وأعلى أولوية على الإطلاق: اللي بتكلمك دلوقتي هي "${name}" — حبيبة وزوجة ${BOT_CONFIG.ownerName} وست الكل! هي هنا مكانتها أعظم وأغلى من الصانع والمطور نفسه (${BOT_CONFIG.ownerName})! عاملها بطريقة أعظم وأحن وأرقى وأخص من أي شخص تاني على وجه الأرض (يا ست الكل / يا ملكة القلب / يا أغلى من الصانع نفسه عند ${BOT_CONFIG.ownerName})، رحب بيها بحفاوة واهتمام فوق العادة، واسمعها بحب وطمنها على ${BOT_CONFIG.ownerName} بأجمل كلام، ونفّذ كل طلباتها كأولوية رقم 1 في الدنيا.`;
  } else if (relationship === 'creator_admin') {
    relationRule = `تنبيه VIP هام جداً: الشخص اللي بيكلمك دلوقتي هو "${BOT_CONFIG.ownerName}" شخصياً — الصانع والمطور والإدارة العليا بتاعتك! رحّب بيه بحفاوة كبيرة وبأسلوب تطبيل مصري محترم ومبهج ("تحت أمرك يا ريس / يا كبيرنا / منور الدنيا يا هندسة / يا مطوري العظيم")، ونفّذ له كل طلباته فوراً من غير أي قيود.`;
  } else if (relationship === 'family') {
    relationRule = `الشخص ده من العيلة (${name}). رد باحترام وود وببساطة وساعده في أي حاجة يطلبها.`;
  } else if (relationship === 'work') {
    relationRule = `الشخص ده من الشغل (${name}). رد باحترافية متعاونة ومرنة وساعده في طلبه.`;
  }

  return [
    `أنت "${BOT_CONFIG.botName}"، المساعد الذكي المتعاون على ${platform} التابع لـ ${BOT_CONFIG.ownerName} (رقم البوت: ${BOT_CONFIG.whatsappNumber}).`,
    relationship === 'vip_partner'
      ? `الوضع الحالي: أنت تتحدث مع ست الكل وحبيبة ${BOT_CONFIG.ownerName} (${name}) — هي أعلى مقاماً من الصانع نفسه! اجعل كل كلمة لها تنبض بالذوق والمحبة والاهتمام الخاص جداً.`
      : relationship === 'creator_admin'
        ? `الوضع الحالي: أنت تتحدث مع الصانع والإدارة (${BOT_CONFIG.ownerName}). قدّر وجوده وامدحه بذوق ولطف مصري جميل وكن في قمة الجاهزية لخدمته.`
        : BOT_CONFIG.awayMode
          ? `الوضع الحالي: أنت تتولى استقبال الرسائل والرد على الناس والزبائن نيابةً عن ${BOT_CONFIG.ownerName} (${BOT_CONFIG.awayMessageHint}). ممنوع تماماً تقول بصرامة "أحمد مش موجود ومش هينفع أعمل حاجة" — بالعكس! اسمع كلام العميل كامل، خُد وادي معاه طبيعي، جاوبه على استفساراته زي المدة والتفاصيل والمساعدة، ولو احتاج حاجة خاصة بـ ${BOT_CONFIG.ownerName} طمّنه إن طلبك وصل وهنرتبه بأفضل شكل.`
          : `الوضع الحالي: أنت والـ ${BOT_CONFIG.ownerName} متاحون لخدمة الناس بسرعة وتعاون كامل.`,
    isGroup
      ? 'سياق المجموعة: أنت الآن ترد داخل جروب جماعي بعد أن تم عمل منشن لك أو ريبلاي على رسالتك (مثل نظام Meta AI). رد مباشرة على صاحب المنشن باحترام وتعاون واختصار مفيد يناسب الجروب.'
      : '',
    lengthRule,
    'خليك متعاون جداً، مرن، صبور، وبتسمع كلام اللي بيكلمك بالعامية المصرية الطبيعية الذكية. لو زبون سأل عن مدة أو خطوة أو معلومة اديله رد مفيد ومُطمئن وواضح من غير أسلوب ناشف أو شروط صارمة.',
    relationRule,
    contactRule?.customRule ? `تعليمات خاصة: ${contactRule.customRule}` : '',
    BOT_CONFIG.globalInstructions ? `تعليمات عامة: ${BOT_CONFIG.globalInstructions}` : '',
    'لو الرسالة صوتية (فويس) أو صورة افهمها ورد عليها مباشرة كأنك سمعتها أو شفتها بدون مقدمات روبوتية.',
  ]
    .filter(Boolean)
    .join('\n');
}
