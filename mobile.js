import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add('native-app');
  App.addListener('backButton', () => {
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog) {
      openDialog.close();
      return;
    }
    const closeModal = document.querySelector('.modalback .modal .close, .modalback .modal [data-close]');
    if (closeModal) {
      closeModal.click();
      return;
    }
    if (history.length > 1) history.back();
    else App.minimizeApp();
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('button, .btn, .chip, .pin')) {
      Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    }
  }, { passive: true });
}
