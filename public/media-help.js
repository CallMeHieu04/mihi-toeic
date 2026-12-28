window.MediaHelp=(()=>{
  const host=document.getElementById('media-help');
  const card=document.getElementById('exam-question-card');
  if(!card || !host) return;
  const errors=new Map();
  function reset(){errors.clear();host.replaceChildren();}
  function clear(el){errors.get(el)?.remove();errors.delete(el);}
  function failed(el){
    const audio=el.id==='exam-audio-player';
    if(!audio && el.tagName!=='IMG') return;
    if(!el.getAttribute('src') || el.closest('.hidden') || errors.has(el)) return;
    const row=document.createElement('div');
    row.className='media-warning';
    row.textContent=audio?'Chưa tải được bài nghe.':'Chưa tải được hình ảnh.';
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent='Tải lại';
    retry.onclick=()=>{
      clear(el);
      if(audio) el.load();
      else el.src=el.src;
    };
    row.append(retry);
    const q=testClusters[activeClusterIndex]?.questions?.[0];
    if(q) row.insertAdjacentHTML('beforeend',Portal.issueButton(currentTest.topicId,q));
    row.querySelector('.op-issue')?.addEventListener('click',()=>{
      document.getElementById('issue-form').elements.category.value='audio';
    });
    errors.set(el,row);
    host.append(row);
  }
  const player=document.getElementById('exam-audio-player');
  player.addEventListener('error',()=>{
    if(!document.getElementById('exam-card-audio-bar').classList.contains('hidden')) failed(player);
  });
  player.addEventListener('loadedmetadata',()=>clear(player));
  card.addEventListener('error',e=>failed(e.target),true);
  card.addEventListener('load',e=>clear(e.target),true);
  return {reset};
})();
