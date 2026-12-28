// Owner authentication is applied before these routes in server.js.
module.exports = function telegramSettings(app,telegram,service) {
  const slots=['morning','evening','nightTarget'];
  function summary(c) {
    const result={
      configured:!!(c.botToken && c.chatId),enabled:c.enabled,
      hasToken:!!c.botToken,chatHint:c.chatId?'••••'+String(c.chatId).slice(-3):'',
      fixedToken:!!process.env.TELEGRAM_BOT_TOKEN,fixedChat:!!process.env.TELEGRAM_CHAT_ID
    };
    for(const slot of slots) {
      result[slot+'Enabled']=c[slot+'Enabled'];
      result[slot+'Time']=c[slot+'Time'];
    }
    return result;
  }
  app.get('/api/telegram/status',async(req,res)=>{
    const c=telegram.getTelegramConfig();
    const info=summary(c);
    if(req.query.verify==='1' && c.botToken) {
      const result=await telegram.verifyBot(c.botToken);
      info.botValid=result.ok;
      info.message=result.ok?'Bot đã xác thực với Telegram.':result.error;
    }
    res.json(info);
  });
  app.post('/api/telegram/config',async(req,res)=>{
    const body=req.body||{},current=telegram.getTelegramConfig();
    const patch={};
    for(const flag of ['enabled',...slots.map(k=>k+'Enabled')]) {
      if(typeof body[flag]==='boolean') patch[flag]=body[flag];
    }
    for(const slot of slots) {
      const key=slot+'Time', value=body[key];
      if(value===undefined) continue;
      if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)||
        (slot==='morning' ? value>='12:00':value<'12:00'))
        return res.status(400).json({error:'Giờ sáng phải trước 12 giờ, giờ tối từ 12 giờ trở đi.'});
      patch[key]=value;
    }
    const chatId=String(body.chatId||'').trim(),token=String(body.botToken||'').trim();
    if(chatId) {
      if(process.env.TELEGRAM_CHAT_ID || !/^[1-9]\d{0,15}$/.test(chatId)) return res.status(400).json({error:'Kiểm tra Chat ID hoặc cấu hình máy chủ.'});
      patch.chatId=chatId;
    }
    if(token) {
      if(process.env.TELEGRAM_BOT_TOKEN || !/^\d{5,15}:[\w-]{25,100}$/.test(token)) return res.status(400).json({error:'Kiểm tra token hoặc cấu hình máy chủ.'});
      const result=await telegram.verifyBot(token);
      if(!result.ok) return res.status(400).json({error:result.error});
      patch.botToken=token;
    }
    if(patch.enabled && (!(patch.botToken||current.botToken)||!(patch.chatId||current.chatId)))
      return res.status(400).json({error:'Cần có cả token và Chat ID để bật Telegram.'});
    if (process.env.RENDER==='true' && (chatId||token)) return res.status(400).json({error:'Dùng biến môi trường và liên kết riêng trên Render.'});
    if(chatId && await service.paired(req.sessionOwner)) return res.status(409).json({error:'Hãy dùng mục liên kết cá nhân.'});
    const saved=telegram.saveTelegramConfig(patch);
    await service.migrate();
    const preferences=require('./telegram-service').settings(patch);
    if(Object.keys(preferences).length) await service.save(req.sessionOwner,preferences);
    res.json(summary(saved));
  });
  app.post('/api/telegram/test',async(req,res)=>{
    const c=telegram.getTelegramConfig();
    const linked=await service.paired(req.sessionOwner);
    if(!c.botToken||!linked?.chat_id) return res.status(400).json({error:'Hãy lưu cấu hình trước khi gửi thử.'});
    try {
      await telegram.sendTelegramMessage('Chào '+await telegram.ownerName()+'! MiHi TOEIC · Tin nhắn kiểm tra. Thiết bị này đã nhận được thông báo từ bot.',null,linked.chat_id);
      res.json({success:true});
    } catch {
      res.status(502).json({error:'Gửi chưa thành công. Kiểm tra mạng, Chat ID và đảm bảo đã bấm Start trong Telegram.'});
    }
  });
};
