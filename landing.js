const previewCard = document.querySelector('.preview-card');
if (previewCard) {
  previewCard.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    window.location.href = 'project.html';
  });
}