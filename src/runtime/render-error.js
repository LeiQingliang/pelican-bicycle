function showRenderIssue(message) {
  const loader = document.getElementById('loader');
  loader.style.display = '';
  loader.setAttribute('aria-hidden', 'false');
  document.body.classList.remove('ready');
  const ui = document.getElementById('ui');
  if (ui) ui.inert = true;
  document.getElementById('loadTxt').textContent = message;
  document.getElementById('loadBar').hidden = true;
  if (!document.getElementById('retryScene')) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.id = 'retryScene';
    retry.textContent = '重新载入';
    retry.onclick = () => location.reload();
    (document.getElementById('loadActions') || loader).append(retry);
  }
}
