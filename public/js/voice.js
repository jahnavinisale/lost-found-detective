import { getSpeechLocale, t } from './i18n.js';

const SpeechRecognitionCtor =
  typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

let activeRecognition = null;
let activeBtn = null;

export function isVoiceSupported() {
  return Boolean(SpeechRecognitionCtor);
}

export function attachVoiceButton(buttonEl, targetInputEl, onStatusChange) {
  if (!buttonEl || !targetInputEl) return;

  if (!isVoiceSupported()) {
    buttonEl.disabled = true;
    buttonEl.classList.add('voice-btn--unsupported');
    buttonEl.title = t('voiceUnsupported');
    if (onStatusChange) {
      onStatusChange(t('voiceUnsupported'), false);
    }
    return;
  }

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
    buttonEl.textContent = '⏹';
    buttonEl.title = t('voiceListening');

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        const current = targetInputEl.value.trim();
        targetInputEl.value = current ? `${current} ${transcript}` : transcript;
        targetInputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };

    recognition.onerror = () => {
      cleanup();
    };

    recognition.onend = () => {
      cleanup();
    };

    function cleanup() {
      if (activeBtn === buttonEl) {
        buttonEl.classList.remove('listening');
        buttonEl.textContent = '🎙️';
        buttonEl.title = t('voiceStart');
        activeRecognition = null;
        activeBtn = null;
      }
    }

    recognition.start();
  });
}
