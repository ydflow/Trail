document.addEventListener('keydown', event => {
  if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape') window.close();
  if (event.key === '1' || event.key === '2') {
    event.preventDefault();
    document.querySelector('[aria-keyshortcuts="' + event.key + '"]').click();
  }
});
