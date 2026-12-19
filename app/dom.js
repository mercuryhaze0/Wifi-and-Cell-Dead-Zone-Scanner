// Small browser utilities shared by the feature modules.
export const select = (selector) => document.querySelector(selector);
export const selectAll = (selector) => [...document.querySelectorAll(selector)];

export function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

export function notify(message) {
  const toast = select('#toast');
  toast.textContent = message;
  toast.style.display = 'block';
  setTimeout(() => { toast.style.display = 'none'; }, 4500);
}

export function downloadFile(filename, content, contentType = 'text/plain') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: contentType }));
  link.href = url;
  link.download = filename;
  link.click();
  // Revoke after the browser has had a chance to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
