// Keep recovery available even when the main game bundle does not reach the browser.
window.addEventListener('error', event => {
  if (event.target instanceof HTMLScriptElement && event.target.hasAttribute('data-entry')) {
    showRenderIssue('游戏文件下载中断。连接恢复后，请重新载入。');
  }
}, true);
