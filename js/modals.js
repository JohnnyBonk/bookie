/**
 * Modal dialog helpers - promise-based wrappers for custom modals
 */

export function showModal(el) {
  el.classList.add('visible');
}

export function hideModal(el) {
  el.classList.remove('visible');
}

/** Shows a text-input modal and resolves with the entered value (or null on cancel) */
export function promptModal(modalEl, inputEl, confirmEl, cancelEl, defaultValue = '') {
  return new Promise((resolve) => {
    inputEl.value = defaultValue;
    showModal(modalEl);
    inputEl.focus();
    inputEl.select();

    const cleanup = () => {
      confirmEl.removeEventListener('click', onConfirm);
      cancelEl.removeEventListener('click', onCancel);
      inputEl.removeEventListener('keydown', onKeydown);
    };
    const onConfirm = () => { cleanup(); hideModal(modalEl); resolve(inputEl.value.trim() || null); };
    const onCancel = () => { cleanup(); hideModal(modalEl); resolve(null); };
    const onKeydown = (e) => {
      if (e.key === 'Enter') onConfirm();
      if (e.key === 'Escape') onCancel();
    };

    confirmEl.addEventListener('click', onConfirm);
    cancelEl.addEventListener('click', onCancel);
    inputEl.addEventListener('keydown', onKeydown);
  });
}

/** Shows a confirmation modal and resolves with true/false */
export function confirmModal(modalEl, confirmEl, cancelEl, message) {
  return new Promise((resolve) => {
    const msgEl = modalEl.querySelector('.modal-message');
    if (msgEl) msgEl.textContent = message;
    showModal(modalEl);

    const cleanup = () => {
      confirmEl.removeEventListener('click', onConfirm);
      cancelEl.removeEventListener('click', onCancel);
      document.removeEventListener('keydown', onKeydown);
    };
    const onConfirm = () => { cleanup(); hideModal(modalEl); resolve(true); };
    const onCancel = () => { cleanup(); hideModal(modalEl); resolve(false); };
    const onKeydown = (e) => {
      if (e.key === 'Enter') onConfirm();
      if (e.key === 'Escape') onCancel();
    };

    confirmEl.addEventListener('click', onConfirm);
    cancelEl.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKeydown);
  });
}
