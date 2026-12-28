const fs = require('fs');
const path = require('path');
const dictionary = require('./dictionary');

const { stateDir: DATA_DIR, writeJson } = require('./lib/storage');
const CONFIG_FILE = path.join(DATA_DIR, 'telegram_config.json');

function getVietnamDate() {
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  return new Date(utc + (3600000 * 7));
}

const escapeHtml = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

const Study = require('./public/study');
let lookupOwner = async () => null;
function setOwnerLookup(fn) { lookupOwner = fn; }
function telegramName(user) {
  return Study.learnerName(user).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
async function ownerName() {
  return telegramName(await lookupOwner());
}

function getTelegramConfig() {
  let fileConfig = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      fileConfig = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch (e) {
      console.error('Không đọc được cấu hình Telegram.');
    }
  }

  return {
    botToken: process.env.TELEGRAM_BOT_TOKEN || fileConfig.botToken || '',
    chatId: process.env.TELEGRAM_CHAT_ID || fileConfig.chatId || '',
    enabled: typeof fileConfig.enabled === 'boolean' ? fileConfig.enabled : true,
    morningEnabled: typeof fileConfig.morningEnabled === 'boolean' ? fileConfig.morningEnabled : true,
    morningTime: fileConfig.morningTime || '08:00',
    lastMorningNotifiedDate: fileConfig.lastMorningNotifiedDate || null,
    eveningEnabled: typeof fileConfig.eveningEnabled === 'boolean' ? fileConfig.eveningEnabled : true,
    eveningTime: fileConfig.eveningTime || '20:00',
    lastEveningNotifiedDate: fileConfig.lastEveningNotifiedDate || null,
    nightTargetEnabled: typeof fileConfig.nightTargetEnabled === 'boolean' ? fileConfig.nightTargetEnabled : true,
    nightTargetTime: fileConfig.nightTargetTime || '21:00',
    lastNightNotifiedDate: fileConfig.lastNightNotifiedDate || null
  };
}

function saveTelegramConfig(updated) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const current = getTelegramConfig();
  const merged = { ...current, ...updated };
  // Never persist tokens supplied through the environment.
  const record = {...merged};
  if(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_CHAT_ID){
    const stored=fs.existsSync(CONFIG_FILE)?JSON.parse(fs.readFileSync(CONFIG_FILE,'utf8')):{};
    if(process.env.TELEGRAM_BOT_TOKEN) record.botToken=stored.botToken||'';
    if(process.env.TELEGRAM_CHAT_ID) record.chatId=stored.chatId||'';
  }
  writeJson(CONFIG_FILE, record);
  return merged;
}

async function verifyBot(token) {
  if (!token) return { ok: false, error: 'Token is missing' };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`,{signal:AbortSignal.timeout(8000)});
    const data = await res.json();
    if (data.ok) {
      return { ok: true, bot: data.result };
    }
    return {ok:false,error:'Telegram từ chối khóa bot. Hãy kiểm tra lại token.'};
  } catch (err) {
    return {ok:false,error:'Không kết nối được Telegram. Kiểm tra mạng của máy chủ và thử lại.'};
  }
}

async function sendTelegramMessage(text, replyMarkup = null, targetChatId = null) {
  const config = getTelegramConfig();
  const token = config.botToken;
  const chatId = targetChatId || config.chatId;

  if (!token || !chatId) {
    throw new Error('Chưa cấu hình Telegram Bot Token hoặc Chat ID');
  }

  const payload = {
    chat_id: chatId,
    text: text,
    parse_mode: 'HTML',
    disable_web_page_preview: false
  };

  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }

  const res=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
    signal:AbortSignal.timeout(15000)
  });
  const data=await res.json();
  if(!data.ok) {
    const error=Error('Telegram từ chối tin nhắn.');
    if(res.status===429 || res.status>=500) error.retryAfter=Number(data.parameters?.retry_after)||300;
    throw error;
  }
  return data.result;
}

async function answerCallback(id,text) {
  const token=getTelegramConfig().botToken;
  const res=await fetch('https://api.telegram.org/bot'+token+'/answerCallbackQuery',{
    method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
    body:JSON.stringify({callback_query_id:id,text})
  });
  if(!res.ok) throw Error('Telegram callback failed');
}

module.exports={setOwnerLookup,ownerName,getTelegramConfig,saveTelegramConfig,verifyBot,sendTelegramMessage,
  handleIncomingTelegramMessage,sendWordCardResponse,answerCallback,getVietnamDate};

async function sendVoiceMessage(voiceUrl, caption = '', targetChatId = null) {
  const config = getTelegramConfig();
  const token = config.botToken;
  const chatId = targetChatId || config.chatId;
  if (!token || !chatId || !voiceUrl) return;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendVoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        voice: voiceUrl,
        caption: caption
      }),signal:AbortSignal.timeout(10000)
    });
    return await res.json();
  } catch (err) {
    console.error('[Telegram sendVoice error]:', err.message);
  }
}

async function handleIncomingTelegramMessage(msg) {
  if (!msg || !msg.text) return;
  const chatId = msg.chat.id;
  const rawText = msg.text.trim();
  const lower = rawText.toLowerCase();

  if(lower.startsWith('/') && lower!=='/random') return;
  // Random word
  if (lower === '/random') {
    const entry = dictionary.getRandomToeicWord();
    if (!entry) {
      return sendTelegramMessage('Chưa có từ vựng ngẫu nhiên!', null, chatId);
    }
    return sendWordCardResponse(chatId, entry);
  }

  // Look up word in dictionary!
  const entry = await dictionary.lookupWord(rawText);
  if (entry) {
    return sendWordCardResponse(chatId, entry);
  } else {
    const notFoundText = `🔍 Không tìm thấy từ "<b>${escapeHtml(rawText)}</b>".

💡 <b>Mẹo tra cứu:</b>
• Bạn hãy kiểm tra lại chính tả từ tiếng Anh nhé (Ví dụ: <code>school</code>, <code>contract</code>, <code>opportunity</code>...).
• Bạn có thể gõ bất kỳ từ vựng tiếng Anh nào để tra nghĩa, phiên âm và nghe phát âm chuẩn!`;
    return sendTelegramMessage(notFoundText, null, chatId);
  }
}

async function sendWordCardResponse(chatId, entry) {
  const raw=entry;
  entry={...raw};
  for(const key of ['word','phonetic','meaningVi','meaningEn','exampleEn','exampleVi','topicName','example']) {
    if(entry[key]) entry[key]=escapeHtml(entry[key]);
  }
  if (entry.isToeic) {
    let msg = `📖 <b>TỪ VỰNG TOEIC: ${escapeHtml(raw.word.toUpperCase())}</b>\n`;
    if (entry.topicName) {
      msg += `🎯 <i>Chủ đề: ${entry.topicName}</i>\n\n`;
    }
    if (entry.phonetic) {
      msg += `🗣️ <b>Phiên âm (Anh - Mỹ / US):</b> <code>${entry.phonetic}</code>\n`;
    } else {
      msg += `🗣️ <b>Phiên âm (Anh - Mỹ / US):</b> <i>(Nghe chi tiết trong audio phát âm đính kèm)</i>\n`;
    }
    msg += `💡 <b>Nghĩa tiếng Việt:</b> <b>${entry.meaningVi}</b>\n`;
    if (entry.meaningEn) {
      msg += `🇺🇸 <b>Nghĩa tiếng Anh:</b> <i>${entry.meaningEn}</i>\n`;
    }
    if (entry.exampleEn) {
      msg += `\n📝 <b>Ví dụ trong đề thi:</b>\n• <i>${entry.exampleEn}</i>\n`;
      if (entry.exampleVi) {
        msg += `• 👉 <i>${entry.exampleVi}</i>\n`;
      }
    }
    msg += `\n🔥 <i>Thuộc bộ 600 từ vựng TOEIC trọng tâm</i>`;

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '📚 Mở Bộ Thẻ Flashcard Trên Web', url: 'https://toeic.minhhieu04.com/?study=vocabulary' }
        ]
      ]
    };

    await sendTelegramMessage(msg, replyMarkup, chatId);

    // Send audio pronunciation if available!
    if (entry.audioUrl) {
      await sendVoiceMessage(entry.audioUrl, `🔊 Phát âm Anh - Mỹ (US): ${raw.word}`, chatId);
    }
  } else {
    // Universal English - Vietnamese dictionary entry (Strictly US English)
    let msg = `📖 <b>TỪ ĐIỂN ANH - MỸ: ${escapeHtml(raw.word.toUpperCase())}</b>\n`;
    if (entry.phonetic) {
      msg += `🗣️ <b>Phiên âm (Anh - Mỹ / US):</b> <code>${entry.phonetic}</code>\n`;
    } else {
      msg += `🗣️ <b>Phiên âm (Anh - Mỹ / US):</b> <i>(Nghe chi tiết trong audio phát âm đính kèm)</i>\n`;
    }
    msg += `💡 <b>Nghĩa tiếng Việt:</b> <b>${entry.meaningVi}</b>\n\n`;

    if (Array.isArray(entry.partsOfSpeech) && entry.partsOfSpeech.length > 0) {
      msg += `📚 <b>Từ loại & Các nghĩa phổ biến:</b>\n`;
      entry.partsOfSpeech.forEach(p => {
        msg += `• [<i>${escapeHtml(p.pos)}</i>]: ${escapeHtml(p.meanings)}\n`;
      });
      msg += `\n`;
    }

    if (entry.example) {
      msg += `📝 <b>Ví dụ:</b> <i>"${entry.example}"</i>\n\n`;
    }

    msg += `🇺🇸 <i>Phát âm & phiên âm chuẩn giọng Mỹ (US English)</i>`;

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '📚 Mở Web MiHi TOEIC Học Bài', url: 'https://toeic.minhhieu04.com/?study=vocabulary' }
        ]
      ]
    };

    await sendTelegramMessage(msg, replyMarkup, chatId);

    if (entry.audioUrl) {
      await sendVoiceMessage(entry.audioUrl, `🔊 Phát âm Anh - Mỹ (US): ${raw.word}`, chatId);
    }
  }
}
