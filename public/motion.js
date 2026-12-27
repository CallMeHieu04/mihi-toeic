/* Short, interruptible animations. Navigation and grading are always synchronous. */
const Motion = (() => {
  const running = new WeakMap();
  const positions = new WeakMap();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const behavior = () => reduced?.matches ? 'instant' : 'smooth';

  function slide(el, direction = 0, distance = 18) {
    if (!el?.animate) return;
    running.get(el)?.cancel();
    if (reduced?.matches) return;
    const x = Math.sign(direction) * distance;
    const y = direction ? 0 : 10;
    const animation = el.animate([
      {opacity:0.38,transform:'translate3d('+x+'px,'+y+'px,0)'},
      {opacity:1,transform:'translate3d(0,0,0)'}
    ], {duration:direction ? 210 : 190,easing:'cubic-bezier(.2,.75,.25,1)'});
    running.set(el,animation);
    const clear = () => {
      if (running.get(el) === animation) running.delete(el);
    };
    animation.onfinish = animation.oncancel = clear;
  }

  function step(el, index, distance) {
    if (!el) return;
    const previous = positions.get(el);
    positions.set(el,index);
    if (previous !== undefined && previous !== index) slide(el,index-previous,distance);
  }

  // Animate the scene, not the 3D face. A new word always starts front-side up.
  function card(el,index) {
    if (!el) return;
    if (el.classList.contains('is-flipped')) {
      el.classList.remove('is-flipped');
      for (const effect of el.getAnimations?.() || []) {
        if (effect.transitionProperty === 'transform') effect.cancel();
      }
    }
    step(el.parentElement,index,36);
  }

  function bindSwipe(scene) {
    if (!scene) return;
    let start = null;
    scene.addEventListener('touchstart',event=>{
      const t=event.touches[0];
      start = event.touches.length===1 && !event.target.closest('button,a,input,select,textarea')
        ? {x:t.clientX,y:t.clientY} : null;
    },{passive:true});
    scene.addEventListener('touchcancel',()=>{ start=null; });
    scene.addEventListener('touchend',event=>{
      if (!start) return;
      const t=event.changedTouches[0];
      const dx=t.clientX-start.x, dy=t.clientY-start.y;
      start=null;
      if (Math.abs(dx)<48 || Math.abs(dx)<Math.abs(dy)*1.6) return;
      if (event.cancelable) event.preventDefault();
      if (dx<0) nextFlashcard();
      else prevFlashcard();
    },{passive:false});
  }

  return {behavior,slide,step,card,bindSwipe};
})();
