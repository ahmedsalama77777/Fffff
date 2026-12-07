// ملف بوت تليجرام منفصل تماماً (مساعد) بنظام Meta AI داخل المجموعات + ترحيب خاص بالإدارة
// للتشغيل: أضف TELEGRAM_BOT_TOKEN (من @BotFather) + GEMINI_API_KEY ثم نفّذ: npm run start:telegram
// ملحوظة مهمة للجروبات: اجعل Group Privacy في @BotFather = Disable عشان البوت يشوف الريبلاي على رسايله بجانب @المنشن.

import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  BOT_CONFIG,
  buildSystemPrompt,
  buildVipPartnerRule,
  detectVipPartnerIdentity,
} from './persona.mjs';

const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const RAW_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const OWNER_ID_ENV = (process.env.TELEGRAM_OWNER_ID || '').trim();
const OWNER_USERNAME_ENV = (process.env.TELEGRAM_OWNER_USERNAME || '')
  .trim()
  .replace(/^@/, '')
  .toLowerCase();

if (!RAW_API_KEY) {
  console.error('خطأ: متغير GEMINI_API_KEY غير موجود في البيئة.');
  process.exit(1);
}

process.on('uncaughtException', (err) => {
  console.error('تم احتواء خطأ غير متوقع في بوت تليجرام:', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('تم احتواء رفض غير معالج في بوت تليجرام:', reason?.message || reason);
});

const ai = new GoogleGenAI({ apiKey: RAW_API_KEY });
const tgChatMemory = new Map();
const verifiedAdminIds = new Set(OWNER_ID_ENV ? [OWNER_ID_ENV] : []);
const verifiedVipIds = new Set();

let botInfo = null;
let botStatus = BOT_TOKEN ? 'جاري الاتصال بتليجرام...' : 'بانتظار وضع TELEGRAM_BOT_TOKEN';
let lastPulseAt = new Date().toISOString();

function verifyAdminPin(pinInput) {
  const expected = (process.env.ADMIN_PIN || '').trim();
  if (!expected || !pinInput) return false;
  const a = Buffer.from(String(pinInput).trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function pushTgHistory(chatId, role, text) {
  const key = String(chatId);
  const list = tgChatMemory.get(key) || [];
  list.push({ role, text: String(text || '').slice(0, 260) });
  if (list.length > 6) list.shift();
  tgChatMemory.set(key, list);
}

async function tgCall(method, payload) {
  if (!BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN غير مضبوط');
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.description || `Telegram API error on ${method}`);
  }
  return data.result;
}

async function downloadTgFileAsPart(fileId, fallbackMime) {
  const fileInfo = await tgCall('getFile', { file_id: fileId });
  if (!fileInfo?.file_path) return null;
  const fileRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${fileInfo.file_path}`);
  if (!fileRes.ok) return null;
  const arrayBuffer = await fileRes.arrayBuffer();
  const contentType = fileRes.headers.get('content-type') || fallbackMime;
  return {
    inlineData: {
      mimeType: contentType.startsWith('application/octet-stream') ? fallbackMime : contentType,
      data: Buffer.from(arrayBuffer).toString('base64'),
    },
  };
}

function isTelegramCreator(fromUser) {
  if (!fromUser) return false;
  const userIdStr = String(fromUser.id || '');
  const usernameLower = String(fromUser.username || '').toLowerCase();
  if (verifiedAdminIds.has(userIdStr)) return true;
  if (OWNER_USERNAME_ENV && usernameLower && usernameLower === OWNER_USERNAME_ENV) {
    return true;
  }
  return false;
}

function isGroupMentionOrReply(message, rawText) {
  if (!botInfo) return false;
  const isReplyToBot = Boolean(message.reply_to_message?.from?.id === botInfo.id);
  if (isReplyToBot) return true;

  const botUsername = String(botInfo.username || '').toLowerCase();
  const entities = [
    ...(Array.isArray(message.entities) ? message.entities : []),
    ...(Array.isArray(message.caption_entities) ? message.caption_entities : []),
  ];

  for (const entity of entities) {
    if (entity.type === 'text_mention' && entity.user?.id === botInfo.id) {
      return true;
    }
    if (entity.type === 'mention' && botUsername) {
      const slice = rawText.slice(entity.offset, entity.offset + entity.length).toLowerCase();
      if (slice === `@${botUsername}`) return true;
    }
  }

  const lower = rawText.toLowerCase();
  return Boolean(
    (botUsername && lower.includes(`@${botUsername}`)) ||
      lower.includes(`@${BOT_CONFIG.botName}`.toLowerCase()) ||
      lower.includes('@مساعد') ||
      lower.includes('@mosaed'),
  );
}

async function generateTelegramReply({
  chatId,
  fromUserId,
  senderName,
  text,
  mediaPart,
  isGroup,
  isCreator,
}) {
  const history = tgChatMemory.get(String(chatId)) || [];
  const uidStr = String(fromUserId || '');

  let contactRule = null;
  if (
    (uidStr && verifiedVipIds.has(uidStr)) ||
    detectVipPartnerIdentity(text, senderName, isGroup ? [] : history)
  ) {
    if (uidStr) verifiedVipIds.add(uidStr);
    contactRule = buildVipPartnerRule(senderName);
  } else if (isCreator) {
    contactRule = {
      name: BOT_CONFIG.ownerName,
      phone: BOT_CONFIG.ownerAdminNumber,
      relationship: 'creator_admin',
      customRule: 'الإدارة والصانع والمطور على تليجرام — عاملُه بحفاوة وفخر وطبلّه باحترام ولطافة.',
      autoReplyEnabled: true,
    };
  }

  const systemInstruction = buildSystemPrompt(senderName, contactRule, {
    isGroup,
    platform: 'تليجرام',
  });

  const historyBlock = history
    .map((h) => `${h.role === 'user' ? senderName : BOT_CONFIG.botName}: ${h.text}`)
    .join('\n');

  const parts = [];
  if (historyBlock) {
    parts.push({ text: `سياق الشات:\n${historyBlock}\n\nالرسالة الجديدة:` });
  }
  if (mediaPart) parts.push(mediaPart);
  if (text) {
    parts.push({ text });
  } else if (mediaPart?.inlineData?.mimeType?.startsWith('audio/')) {
    parts.push({ text: 'اسمع الفويس نوت ده ورد بتعاون واختصار طبيعي.' });
  } else if (mediaPart?.inlineData?.mimeType?.startsWith('image/')) {
    parts.push({ text: 'شوف الصورة دي وعلق عليها بتعاون ووضوح.' });
  }

  const isTextOnly = !mediaPart;
  const candidateModels =
    BOT_CONFIG.ultraFastMode && isTextOnly
      ? [
          { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
          { model: 'gemini-2.5-flash', thinkingLevel: undefined },
          { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
        ]
      : [
          { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
          { model: 'gemini-2.5-flash', thinkingLevel: undefined },
        ];

  for (const candidate of candidateModels) {
    try {
      const config = { systemInstruction };
      if (candidate.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: candidate.thinkingLevel };
      }
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: { parts },
        config,
      });
      const reply = (response.text || '').trim();
      if (reply) return reply;
    } catch (err) {
      const msg = err?.message || String(err);
      console.error(`فشل نموذج تليجرام (${candidate.model}):`, msg);
      if (!msg.includes('404') && !msg.includes('NOT_FOUND')) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  return 'أهلاً بيك! واجهت لحظة تحميل خفيفة، ابعتلي تاني وأنا تحت أمرك فوراً.';
}

async function handleTelegramMessage(message) {
  if (!message || message.from?.is_bot) return;
  const chatId = message.chat?.id;
  if (!chatId) return;

  const chatType = message.chat?.type || 'private';
  const isGroup = chatType === 'group' || chatType === 'supergroup';
  const rawText = (message.text || message.caption || '').trim();

  // أمر توثيق الإدارة السريع على تليجرام باستخدام ADMIN_PIN
  if (rawText.startsWith('/iamadmin')) {
    const pin = rawText.replace('/iamadmin', '').trim();
    if (verifyAdminPin(pin)) {
      verifiedAdminIds.add(String(message.from.id));
      await tgCall('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: message.message_id,
        text: `أهلاً يا ${BOT_CONFIG.ownerName} باشا! تم توثيقك كـ الإدارة والصانع رسمياً في تليجرام، تحت أمرك يا كبيرنا في أي وقت.`,
      });
    } else {
      await tgCall('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: message.message_id,
        text: 'الرقم السري (ADMIN_PIN) غير صحيح أو غير مضبوط في إعدادات الاستضافة.',
      });
    }
    return;
  }

  // في الجروبات: نظام Meta AI (يرد فقط عند المنشن أو الريبلاي على رسالة البوت)
  if (isGroup && BOT_CONFIG.groupMentionOnly && !isGroupMentionOrReply(message, rawText)) {
    return;
  }

  if (rawText === '/start') {
    const isCreator = isTelegramCreator(message.from);
    const isVip = verifiedVipIds.has(String(message.from?.id || ''));
    await tgCall('sendMessage', {
      chat_id: chatId,
      reply_to_message_id: message.message_id,
      text: isVip
        ? `أهلاً بيكي يا ست الكل آلاء! إنتي هنا أغلى وأعظم من الصانع نفسه، أمرك مطاع في أي وقت!`
        : isCreator
          ? `أهلاً وسهلاً بصانعي ومديري الغالي ${BOT_CONFIG.ownerName}! البوت شغال تحت أمرك 24 ساعة بأعلى كفاءة.`
          : `أهلاً بيك! أنا ${BOT_CONFIG.botName}، المساعد الذكي المتعاون معاك في أي استفسار أو طلب. اتفضل اسألني وأنا بسمعك!`,
    });
    return;
  }

  let mediaPart = null;
  try {
    if (message.voice?.file_id) {
      mediaPart = await downloadTgFileAsPart(message.voice.file_id, message.voice.mime_type || 'audio/ogg');
    } else if (message.audio?.file_id) {
      mediaPart = await downloadTgFileAsPart(message.audio.file_id, message.audio.mime_type || 'audio/mpeg');
    } else if (Array.isArray(message.photo) && message.photo.length > 0) {
      const largest = message.photo[message.photo.length - 1];
      mediaPart = await downloadTgFileAsPart(largest.file_id, 'image/jpeg');
    }
  } catch (mediaErr) {
    console.error('تعذر تحميل ميديا تليجرام:', mediaErr?.message || mediaErr);
  }

  let cleanText = rawText;
  if (botInfo?.username && cleanText) {
    cleanText = cleanText.replace(new RegExp(`@${botInfo.username}`, 'gi'), '').trim();
  }
  if (!cleanText && !mediaPart) return;

  const isCreator = isTelegramCreator(message.from);
  const senderName = isCreator
    ? BOT_CONFIG.ownerName
    : [message.from?.first_name, message.from?.last_name].filter(Boolean).join(' ') ||
      message.from?.username ||
      'صديق';

  void tgCall('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});

  const reply = await generateTelegramReply({
    chatId,
    fromUserId: message.from?.id,
    senderName,
    text: cleanText,
    mediaPart,
    isGroup,
    isCreator,
  });

  if (reply) {
    pushTgHistory(chatId, 'user', `${senderName}: ${cleanText || '[صورة/صوت]'}`);
    pushTgHistory(chatId, 'assistant', reply);
    await tgCall('sendMessage', {
      chat_id: chatId,
      reply_to_message_id: message.message_id,
      text: reply,
    });
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health' || urlPath === '/pulse') {
    lastPulseAt = new Date().toISOString();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        bot: BOT_CONFIG.botName,
        platform: 'telegram',
        username: botInfo?.username || null,
        status: botStatus,
        lastPulseAt,
      }),
    );
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;padding:24px;background:#f8fafc">
  <h2>${BOT_CONFIG.botName} — بوت تليجرام المستقل</h2>
  <p>الحالة: <strong>${botStatus}</strong></p>
  <p>يوزر البوت: <code>@${botInfo?.username || 'غير معروف بعد'}</code></p>
  <p>نظام الجروبات: ${BOT_CONFIG.groupMentionOnly ? 'يرد عند المنشن أو الريبلاي فقط (Meta AI)' : 'يرد على كل الرسائل'}</p>
  </body></html>`);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`خادم تليجرام لـ ${BOT_CONFIG.botName} يعمل على بورت ${PORT}`);
});

async function startTelegramPolling() {
  if (!BOT_TOKEN) {
    console.warn('تنبيه: أضف TELEGRAM_BOT_TOKEN في متغيرات البيئة لتشغيل بوت تليجرام.');
    return;
  }

  let offset = 0;
  while (true) {
    try {
      if (!botInfo) {
        botInfo = await tgCall('getMe', {});
        botStatus = `متصل ويعمل (@${botInfo.username})`;
        console.log(`تم تشغيل بوت تليجرام بنجاح: @${botInfo.username}`);
      }

      const updates = await tgCall('getUpdates', {
        offset,
        timeout: 30,
        allowed_updates: ['message'],
      });

      for (const update of updates) {
        offset = update.update_id + 1;
        if (update.message) {
          void handleTelegramMessage(update.message).catch((err) => {
            console.error('خطأ في معالجة رسالة تليجرام:', err?.message || err);
          });
        }
      }
    } catch (err) {
      botStatus = `إعادة اتصال تلقائية: ${err?.message || err}`;
      console.error('خطأ في اتصال تليجرام:', err?.message || err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

void startTelegramPolling();
