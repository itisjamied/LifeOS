export type FeedbackKind = "tap" | "check" | "complete";
export type FeedbackPreferences = { sound: boolean; haptics: boolean; volume: number };

export const DEFAULT_FEEDBACK: FeedbackPreferences = { sound: true, haptics: true, volume: 0.35 };
export const FEEDBACK_STORAGE_KEY = "lifeos-feedback-v1";
export const FEEDBACK_ASSETS: Record<FeedbackKind, string> = {
  tap: "/audio/tap-v1.mp3",
  check: "/audio/check-v1.mp3",
  complete: "/audio/complete-v1.mp3",
};

export function parseFeedbackPreferences(value: unknown): FeedbackPreferences {
  const data = value && typeof value === "object" ? (value as Partial<FeedbackPreferences>) : {};
  return {
    sound: typeof data.sound === "boolean" ? data.sound : DEFAULT_FEEDBACK.sound,
    haptics: typeof data.haptics === "boolean" ? data.haptics : DEFAULT_FEEDBACK.haptics,
    volume:
      typeof data.volume === "number" && Number.isFinite(data.volume)
        ? Math.min(1, Math.max(0, data.volume))
        : DEFAULT_FEEDBACK.volume,
  };
}

let preferences = DEFAULT_FEEDBACK;
const subscribers = new Set<() => void>();
let context: AudioContext | undefined;
let gain: GainNode | undefined;
let source: AudioBufferSourceNode | undefined;
const encoded = new Map<FeedbackKind, Promise<ArrayBuffer>>();
const decoded = new Map<FeedbackKind, Promise<AudioBuffer>>();
let sequence = 0;
let lastFeedback = -Infinity;
let lastInputWasTouch = false;

export const getFeedbackPreferences = () => preferences;
export const getServerFeedbackPreferences = () => DEFAULT_FEEDBACK;
export function subscribeFeedback(listener: () => void) {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function supportsHaptics() {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function" &&
    navigator.maxTouchPoints > 0 &&
    window.matchMedia("(any-pointer: coarse)").matches
  );
}

function stopFeedback() {
  sequence++;
  try {
    source?.stop();
  } catch {
    /* Already ended. */
  }
  source = undefined;
  try {
    if (supportsHaptics()) navigator.vibrate(0);
  } catch {
    /* Optional device capability. */
  }
}

function publish(next: FeedbackPreferences) {
  preferences = next;
  if (gain && context) gain.gain.setValueAtTime(next.sound ? next.volume : 0, context.currentTime);
  stopFeedback();
  subscribers.forEach((listener) => listener());
}

export function updateFeedbackPreferences(patch: Partial<FeedbackPreferences>) {
  publish(parseFeedbackPreferences({ ...preferences, ...patch }));
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    /* Session settings still work. */
  }
  if (preferences.sound) preloadFeedback();
}

function loadEncoded(kind: FeedbackKind) {
  let promise = encoded.get(kind);
  if (!promise) {
    promise = fetch(FEEDBACK_ASSETS[kind]).then((response) => {
      if (!response.ok || !response.headers.get("content-type")?.startsWith("audio/"))
        throw new Error("Feedback sound unavailable");
      return response.arrayBuffer();
    });
    encoded.set(kind, promise);
    void promise.catch(() => {
      encoded.delete(kind);
    });
  }
  return promise;
}

export function preloadFeedback() {
  if (typeof window === "undefined" || !preferences.sound) return;
  for (const kind of Object.keys(FEEDBACK_ASSETS) as FeedbackKind[])
    void loadEncoded(kind).catch(() => {});
}

function loadDecoded(kind: FeedbackKind, audioContext: AudioContext) {
  let promise = decoded.get(kind);
  if (!promise) {
    promise = loadEncoded(kind).then((buffer) => audioContext.decodeAudioData(buffer.slice(0)));
    decoded.set(kind, promise);
    void promise.catch(() => {
      decoded.delete(kind);
    });
  }
  return promise;
}

/** Called synchronously within user input; never create or resume audio on page load. */
export function unlockFeedback() {
  if (
    typeof window === "undefined" ||
    document.hidden ||
    !preferences.sound ||
    preferences.volume === 0
  )
    return;
  try {
    if (!context || context.state === "closed") {
      const Constructor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Constructor) return;
      context = new Constructor();
      decoded.clear();
      gain = context.createGain();
      gain.gain.value = preferences.volume;
      gain.connect(context.destination);
    }
    if (context.state !== "running") void context.resume().catch(() => {});
    for (const kind of Object.keys(FEEDBACK_ASSETS) as FeedbackKind[])
      void loadDecoded(kind, context).catch(() => {});
  } catch {
    /* Audio must never interrupt the user's action. */
  }
}

export function playFeedback(
  kind: FeedbackKind,
  // Everyday navigation/disclosure taps stay tactile; only checkoffs make sound.
  { haptic = lastInputWasTouch, sound = kind !== "tap" } = {},
) {
  if (typeof window === "undefined" || document.hidden) return;
  const now = performance.now();
  if (now - lastFeedback < 65 && kind !== "complete") return;
  lastFeedback = now;
  if (haptic && preferences.haptics && supportsHaptics()) {
    try {
      navigator.vibrate(kind === "complete" ? [12, 35, 18] : kind === "check" ? 12 : 6);
    } catch {
      /* Unsupported or denied. */
    }
  }
  if (!sound || !preferences.sound || preferences.volume === 0) return;
  unlockFeedback();
  const audioContext = context;
  if (!audioContext || !gain) return;
  const currentSequence = ++sequence;
  void loadDecoded(kind, audioContext)
    .then((buffer) => {
      // Drop delayed or superseded requests instead of making a burst of stale sounds.
      if (
        sequence !== currentSequence ||
        performance.now() - now > 200 ||
        document.hidden ||
        !preferences.sound ||
        preferences.volume === 0 ||
        audioContext.state !== "running"
      )
        return;
      try {
        source?.stop();
        source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(gain!);
        source.start();
      } catch {
        /* Playback is optional. */
      }
    })
    .catch(() => {});
}

/** Covers native controls and custom buttons throughout every route. */
export function feedbackForControl(control: Element): FeedbackKind | null {
  if (
    control.closest('[data-feedback="none"], [inert], [aria-disabled="true"]') ||
    control.matches(":disabled")
  )
    return null;
  if (control.matches('input[type="checkbox"]'))
    return (control as HTMLInputElement).checked ? "check" : "tap";
  if (control.matches('input[type="radio"]'))
    return (control as HTMLInputElement).checked ? "tap" : null;
  return "tap";
}

export function initializeFeedback() {
  try {
    publish(
      parseFeedbackPreferences(JSON.parse(localStorage.getItem(FEEDBACK_STORAGE_KEY) ?? "null")),
    );
  } catch {
    /* Defaults for unavailable storage. */
  }
  preloadFeedback();
  const unlock = (event: Event) => {
    if (!event.isTrusted) return;
    lastInputWasTouch =
      event.type === "pointerdown" &&
      ["touch", "pen"].includes((event as PointerEvent).pointerType);
    unlockFeedback();
  };
  const click = (event: MouseEvent) => {
    if (
      !event.isTrusted ||
      event.detail > 1 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest(
      'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="checkbox"]',
    );
    if (!control || target?.closest('input, select, textarea, [contenteditable="true"]')) return;
    const kind = feedbackForControl(control);
    if (kind) playFeedback(kind);
  };
  const change = (event: Event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const control = event.target;
    if (!control.matches('select, input[type="checkbox"], input[type="radio"]')) return;
    const kind = feedbackForControl(control);
    if (kind) playFeedback(kind);
  };
  const visibility = () => {
    if (document.hidden) {
      stopFeedback();
      if (context?.state === "running") void context.suspend().catch(() => {});
    }
  };
  const storage = (event: StorageEvent) => {
    if (event.key !== FEEDBACK_STORAGE_KEY && event.key !== null) return;
    try {
      publish(parseFeedbackPreferences(JSON.parse(event.newValue ?? "null")));
    } catch {
      /* Ignore invalid settings. */
    }
    preloadFeedback();
  };
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);
  // Capture also covers dialogs that stop bubbling and reads native checked state
  // before an asynchronous React handler can restore its controlled value.
  document.addEventListener("click", click, true);
  document.addEventListener("change", change, true);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("storage", storage);
  return () => {
    document.removeEventListener("pointerdown", unlock, true);
    document.removeEventListener("keydown", unlock, true);
    document.removeEventListener("click", click, true);
    document.removeEventListener("change", change, true);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("storage", storage);
    stopFeedback();
  };
}
