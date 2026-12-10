import { getSpeechLocale, t } from './i18n.js';
import { iconSvg } from './icons.js';

const SpeechRecognitionCtor =
  typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

let activeRecognition = null;
let activeBtn = null;

/** Returns true if browser Web Speech recognition is available. */
export function isVoiceSupported() {
  return Boolean(SpeechRecognitionCtor);
}

/** Attaches voice dictation behavior to a microphone button and target input. */
export function attachVoiceButton(buttonEl, targetInputEl, onStatusChange) {
  if (!buttonEl || !targetInputEl) return;

  buttonEl.innerHTML = iconSvg('mic', 'icon icon--sm');

  if (!isVoiceSupported()) {
    buttonEl.disabled = true;
    buttonEl.classList.add('voice-btn--unsupported');
    buttonEl.title = t('voiceUnsupported');
    buttonEl.setAttribute('aria-label', t('voiceUnsupported'));
    if (onStatusChange) {
      onStatusChange(t('voiceUnsupported'), false);
    }
    return;
  }

  buttonEl.setAttribute('aria-label', buttonEl.title || t('voiceStart'));

  buttonEl.addEventListener('click', () => {
    if (activeRecognition && activeBtn === buttonEl) {
      activeRecognition.stop();
      return;
    }
    if (activeRecognition) {
      activeRecognition.stop();
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = getSpeechLocale();
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    activeRecognition = recognition;
    activeBtn = buttonEl;
    buttonEl.classList.add('listening');
    buttonEl.innerHTML = iconSvg('stop', 'icon icon--sm');
    buttonEl.title = t('voiceListening');
    buttonEl.setAttribute('aria-label', t('voiceListening'));

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        const current = targetInputEl.value.trim();
        targetInputEl.value = current ? `${current} ${transcript}` : transcript;
        targetInputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };

    recognition.onerror = () => cleanup();
    recognition.onend = () => cleanup();

    function cleanup() {
      if (activeBtn === buttonEl) {
        buttonEl.classList.remove('listening');
        buttonEl.innerHTML = iconSvg('mic', 'icon icon--sm');
        buttonEl.title = t('voiceStart');
        buttonEl.setAttribute('aria-label', t('voiceStart'));
        activeRecognition = null;
        activeBtn = null;
      }
    }

    recognition.start();
  });
}
