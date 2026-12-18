(() => {
  const panel = document.getElementById('graphsDialog');
  const launch = document.getElementById('graphsLaunchButton');
  const frame = document.getElementById('graphsFrame');
  const open = () => {
    if (!document.getElementById('dashboard').classList.contains('active') || panel.open) return;
    document.getElementById('hamburgerMenu').classList.remove('open');
    if (!frame.hasAttribute('src')) frame.src = 'graphs/index.html';
    panel.showModal();
  };
  launch.addEventListener('click', open);
  document.getElementById('graphsMenuButton').addEventListener('click', open);
  document.getElementById('graphsCloseButton').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    if (launch.getClientRects().length) launch.focus({ preventScroll: true });
  });
  frame.addEventListener('load', () => {
    frame.contentDocument?.addEventListener('keydown', e => {
      if (e.key === 'Escape' && panel.open) {
        e.preventDefault();
        panel.close();
      }
    });
  });
})();
