(() => {
  const panel=document.getElementById('geometryDialog');
  const menu=document.getElementById('geometryMenuButton');
  const launch=document.getElementById('geometryLaunchButton');
  const frame=document.getElementById('geometryFrame');
  const close=document.getElementById('geometryCloseButton');
  function open(){
    // The editor doesn't use course data; the entry point belongs to the student dashboard.
    if(!document.getElementById('dashboard').classList.contains('active')||panel.open)return;
    document.getElementById('hamburgerMenu').classList.remove('open');
    if(!frame.hasAttribute('src'))frame.src='geometry/index.html';
    panel.showModal();
  }
  launch.addEventListener('click',open);
  menu.addEventListener('click',open);
  close.addEventListener('click',()=>panel.close());
  panel.addEventListener('close',()=>{if(launch.getClientRects().length)launch.focus({preventScroll:true});});
  // A dialog keyboard shortcut also works while focus is inside the same-origin workspace.
  frame.addEventListener('load',()=>{
    frame.contentDocument?.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.open){e.preventDefault();panel.close();}});
  });
})();
