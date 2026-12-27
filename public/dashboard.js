const Dashboard = (() => {
  const card='rounded-3xl bg-white border border-slate-200 p-5 sm:p-6';
  const link='text-sm font-bold text-indigo-700 hover:underline';
  const el=id=>document.getElementById(id);
  let current, last;
  function reset(){
    current=null;
    Community.reset();
    for(const id of ['db-scores','db-badges','learning-dashboard']) el(id)?.replaceChildren();
  }
  function rewards(a,minutes,best){
    const words=a.actions?.word?.total||0, reviews=a.actions?.review?.total||0;
    const badges=[
      ['Khởi động',a.totals.answered,1,'câu đã làm','pencil'],
      ['Bách phát',a.totals.correct,100,'câu đúng','target'],
      ['Toàn diện',a.parts,7,'Part đã thử','layers'],
      ['Về đích',a.totals.exams,1,'đề thi làm đủ câu','flag'],
      ['Bền bỉ',best,7,'ngày liên tiếp','flame'],
      ['Tập trung',minutes,60,'phút học','clock'],
      ['Chăm chỉ',minutes,600,'phút học','award'],
      ['Vốn từ',words,100,'lượt học từ','book-open'],
      ['Ôn kỹ',reviews,25,'lượt ôn câu sai','notebook-pen']
    ];
    const count=badges.filter(([,value,target])=>value>=target).length;
    const xp=minutes*2+a.totals.correct+50*a.totals.exams+25*count+words+2*reviews;
    return {badges,count,xp};
  }
  function render(d){
    current=d;
    Community.render(d);
    last=null;
    const recent=d.achievements.recent;
    el('db-scores').innerHTML=`<section class="${card}">
      <h3 class="font-black text-lg">Điểm thi gần đây</h3>
      <p class="text-sm text-slate-500 mt-1">Tối đa 6 bài Mini và Full Test đã trả lời đủ câu · Thang 990</p>
      ${recent.length?`<div class="flex gap-2 items-end mt-5 text-center text-xs">${recent.map(r=>`
        <div class="flex-1 max-w-28"><b>${r.score}</b>
        <div class="rounded-t-lg mx-auto w-3/4 my-1 ${r.kind==='mini'?'bg-teal-500':'bg-indigo-500'}" style="height:${Math.max(2,r.score/8)}px"></div>
        ${r.kind==='mini'?'Mini':'Full'}<br>${r.date.slice(5).split('-').reverse().join('/')}</div>`).join('')}</div>`:
      '<p class="mt-4 text-sm">Hoàn thành một đề ở chế độ thi để xem điểm đầu tiên.</p>'}
    </section>`;
    tick(getStudyTimeData(),d.today);
  }
  function tick(time,today){
    const d=current;
    if(!d) return;
    if(today!==d.today){current=null;Learning.load(true);return;}
    const a=d.achievements, streak=getStreakData();
    const minutes=Math.floor(Math.max(a.seconds,time.totalSeconds||0)/60);
    const daily=Math.max(d.minutes,Math.floor((time.daily?.[today]?.total||0)/60));
    const key=[minutes,daily,streak.currentStreak].join('/');
    if(last===key) return;
    if(last!==null) renderDashboardView();
    last=key;
    const {badges,count,xp}=rewards(a,minutes,Math.max(a.best,streak.bestStreak||0));
    const tasks=d.plan[0].tasks;
    const missions=[
      ['Học hôm nay',daily,d.goal.minutes,'phút',"switchTab('learning-path',true)"],
      ['Làm bài tập',a.day.answered,20,'câu','Dashboard.launch(0)'],
      ['Học từ vựng',a.actions?.word?.today||0,10,'từ',"switchTab('vocabulary',true)"],
      ...((d.due||a.actions?.review?.today)?[['Ôn câu sai',a.actions?.review?.today||0,Math.min(5,d.due+(a.actions?.review?.today||0)),'câu',"Notebook.open('active')"]]:[]),
      ...tasks.map((t,i)=>['Luyện Part '+t.part,t.completed,t.count,'câu',`Dashboard.launch(${i})`])
    ];
    el('learning-dashboard').innerHTML=`<div class="grid lg:grid-cols-3 gap-6">
      <section class="rounded-3xl p-6 text-white flex flex-col justify-between gap-5" style="background:linear-gradient(130deg,#312e81,#5444e4)">
        <div><p class="font-medium text-indigo-100">Mục tiêu ${d.goal.target} TOEIC</p>
        <h2 class="text-3xl font-black my-2">Cấp ${1+Math.floor(xp/500)} · ${xp} XP</h2>
        <div class="rounded-full bg-white/20 h-2"><div class="h-full rounded-full bg-teal-300" style="width:${(xp%500)/5}%"></div></div>
        <p class="text-xs mt-2">Còn ${500-xp%500} XP để lên cấp</p></div>
        <div class="text-sm space-y-1"><p>Chuỗi hiện tại · <b>${streak.currentStreak} ngày</b></p>
        <p>Hạng theo giờ học tuần này · <b>${d.ranking?d.ranking.position+' / '+d.ranking.participants:'Chưa xếp hạng'}</b></p>
        <p>Đã học · <b>${formatStudyTime(minutes*60)}</b></p></div>
        <p class="text-xs leading-5 text-indigo-100">+2 XP/phút học · +1/câu đúng · +1/từ · +2/câu ôn · +25/huy hiệu · +50/đề Mini hoặc Full thi đủ câu</p>
      </section>
      <section class="${card} lg:col-span-2">
        <div class="flex justify-between items-center"><h3 class="text-lg font-black">Nhiệm vụ hôm nay</h3><b class="text-indigo-700">${missions.filter(([,v,n])=>v>=n).length}/${missions.length}</b></div>
        ${missions.map(([name,v,n,unit,action])=>`<button onclick="${action}" class="w-full text-left block py-2 group">
          <span class="flex justify-between text-sm mb-1 font-semibold group-hover:text-indigo-600"><span>${name}</span>
          <span class="${v>=n?'text-teal-700':'text-slate-500'}">${Math.min(v,n)}/${n} ${unit} ${v>=n?'✓':'→'}</span></span>
          <span class="block h-1.5 rounded-full bg-slate-100"><span class="block h-full rounded-full ${v>=n?'bg-teal-500':'bg-indigo-500'}" style="width:${Math.min(100,100*v/n)}%"></span></span></button>`).join('')}
        <div class="flex flex-wrap gap-4 border-t mt-3 pt-4">
          <button class="${link}" onclick="Tutor.open()">✦ Gia sư TOEIC</button>
          <button class="${link}" onclick="Notebook.open('${d.due?'due':'active'}')">${d.due?d.due+' câu đến hạn':'Sổ tay câu sai'}</button>
          <button class="${link}" onclick="${d.reviewWords?'Learning.words()':"switchTab('vocabulary',true)"}">${d.reviewWords?d.reviewWords+' từ đến hạn':'Học từ vựng'}</button>
        </div>
      </section></div>`;
    el('db-badges').innerHTML=`<section class="${card}"><h3 class="text-lg font-black">Huy hiệu · ${count}/${badges.length}</h3>
      ${badges.map(([name,v,n,label,icon])=>`<div class="flex items-center gap-3 mt-4">
        <span class="rounded-2xl p-3 ${v>=n?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-400'}"><i data-lucide="${icon}" class="w-5 h-5"></i></span>
        <div class="text-sm"><b>${name} ${v>=n?'✓':''}</b><p class="text-xs text-slate-500">${Math.min(v,n)}/${n} ${label}</p><progress class="badge-meter" value="${Math.min(v,n)}" max="${n}"></progress></div></div>`).join('')}</section>`;
    window.lucide?.createIcons();
  }
  function launch(i){
    const t=current.plan[0].tasks[i];
    startTest(t.id,t.name,true);
  }
  return {reset,render,tick,launch,rewards};
})();
