const Learning=require('./learning');
const Notebook=require('./notebook');
const Study=require('../public/study');
async function agenda(db,id,p,now) {
  const today=Study.vnDate(now);
  const history=[...(p.history||[])].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  const model=Learning.build({...p,history},today,await Notebook.dueSchedule(db,id,today));
  if(model.latest && (model.latest.score<0 || model.latest.score>990))model.latest=null;
  return model;
}
function morning(s,model) {
  const lines=['🌅 <b>Chào buổi sáng, '+s.name+'!</b>',
    '🎯 Mục tiêu TOEIC · '+s.target+' điểm',
    '🔥 Chuỗi học · '+s.streak+' ngày liên tiếp',
    model.latest?'📈 Điểm thi gần nhất · '+model.latest.score+'/990 ('+model.latest.day+')':'📈 Chưa có điểm Mini/Full Test hoàn chỉnh.',
    '', '📋 <b>Nhiệm vụ hôm nay</b>'];
  if(model.reviewWords)lines.push('☐ Ôn '+model.reviewWords+' từ vựng đến hạn');
  if(model.due)lines.push('☐ Làm lại '+model.due+' câu sai đến hạn');
  for(const task of model.plan[0].tasks) {
    const remaining=Math.max(0,task.count-task.completed);
    lines.push((remaining?'☐ ':'✅ ')+'Part '+task.part+' · '+(remaining?'Luyện thêm '+remaining+' câu':'Đã hoàn thành '+task.count+' câu'));
  }
  lines.push('', '⏱ Đã học '+s.minutes+'/'+s.goal+' phút theo lộ trình hôm nay.');
  if(s.minutes<s.required)lines.push('🔥 Cần thêm '+(s.required-s.minutes)+' phút để giữ chuỗi.');
  else lines.push('🔥 Đã giữ chuỗi hôm nay.');
  if(model.weak.length) {
    const part=model.parts[model.weak[0]-1];
    lines.push('💡 Part '+part.part+' có tỷ lệ đúng thấp nhất trong các Part dưới mục tiêu · '+part.accuracy+'% qua '+part.answered+' câu trong 30 ngày. Hãy ưu tiên ôn phần này.');
  } else lines.push('💡 '+(model.parts.some(p=>p.answered>=5)?'Tiếp tục luyện theo lộ trình và ôn lại câu sai.':'Luyện thêm các Part để có đủ kết quả phân tích điểm yếu.'));
  return lines.join('\n');
}
const text=html=>html.replace(/<\/?b>/g,'').replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&amp;','&');
module.exports={agenda,morning,text};
