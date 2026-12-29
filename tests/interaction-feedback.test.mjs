import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";

const source = await fs.readFile(
  new URL("../src/lib/interaction-feedback.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
let revision = 0;
const load = () =>
  import(
    `data:text/javascript;base64,${Buffer.from(`${compiled}\n//# sourceURL=interaction-feedback-${revision++}.js`).toString("base64")}`
  );
const flush = () => new Promise((resolve) => setImmediate(resolve));

function browser(t, options = {}) {
  const saved = new Map();
  const names = [
    "window",
    "document",
    "navigator",
    "localStorage",
    "performance",
    "fetch",
    "Element",
  ];
  for (const name of names) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  t.after(() => {
    state.cleanup?.();
    for (const [name, descriptor] of saved)
      descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name];
  });
  const listeners = new Map();
  const documentListeners = new Map();
  const state = {
    now: 1000,
    sources: [],
    pulses: [],
    contexts: [],
    fetches: [],
    decodeCount: 0,
    stored: null,
    pendingDecodes: [],
  };
  class FakeElement {
    constructor(tag = "button", type = "") {
      this.tag = tag;
      this.type = type;
      this.checked = false;
      this.disabled = false;
      this.silent = false;
    }
    closest(selector) {
      if (selector.includes("data-feedback")) return this.silent ? this : null;
      if (selector.startsWith("input,"))
        return ["input", "select", "textarea"].includes(this.tag) ? this : null;
      return this.tag === "button" || this.tag === "a" ? this : null;
    }
    matches(selector) {
      if (selector === ":disabled") return this.disabled;
      return selector
        .split(", ")
        .some(
          (part) =>
            part === this.tag || (part === `input[type="${this.type}"]` && this.tag === "input"),
        );
    }
  }
  class Context {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      state.contexts.push(this);
    }
    createGain() {
      return { gain: { value: 0, setValueAtTime() {} }, connect() {} };
    }
    resume() {
      if (options.denyAudio) return Promise.reject(new Error("denied"));
      this.state = "running";
      return Promise.resolve();
    }
    suspend() {
      this.state = "suspended";
      return Promise.resolve();
    }
    decodeAudioData(buffer) {
      state.decodeCount++;
      const result = { clip: new Uint8Array(buffer)[0] };
      return options.deferDecode
        ? new Promise((resolve) => state.pendingDecodes.push(() => resolve(result)))
        : Promise.resolve(result);
    }
    createBufferSource() {
      const node = {
        started: false,
        stopped: false,
        buffer: null,
        connect() {},
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
      };
      state.sources.push(node);
      return node;
    }
  }
  const values = {
    Element: FakeElement,
    window: {
      AudioContext: options.noAudio ? undefined : Context,
      matchMedia: () => ({ matches: !options.desktop }),
      addEventListener: (name, fn) => listeners.set(name, fn),
      removeEventListener: (name) => listeners.delete(name),
    },
    document: {
      hidden: false,
      addEventListener: (name, fn) => documentListeners.set(name, fn),
      removeEventListener: (name) => documentListeners.delete(name),
    },
    navigator: {
      maxTouchPoints: options.desktop ? 0 : 5,
      vibrate: options.noVibration
        ? undefined
        : (pattern) => {
            state.pulses.push(pattern);
            return true;
          },
    },
    localStorage: {
      getItem: () => {
        if (options.blockStorage) throw new Error("blocked");
        return state.stored;
      },
      setItem: (_key, value) => {
        if (options.blockStorage) throw new Error("blocked");
        state.stored = value;
      },
    },
    performance: { now: () => state.now },
    fetch: async (url) => {
      state.fetches.push(url);
      if (options.offline) throw new Error("offline");
      return {
        ok: true,
        headers: { get: () => (options.html ? "text/html" : "audio/mpeg") },
        arrayBuffer: async () =>
          new Uint8Array([url.includes("complete") ? 3 : url.includes("check") ? 2 : 1]).buffer,
      };
    },
  };
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  state.emit = (name, event = {}) => {
    state.now += 100;
    documentListeners.get(name)?.({ isTrusted: true, type: name, detail: 1, ...event });
  };
  state.storage = (value) =>
    listeners.get("storage")?.({ key: "lifeos-feedback-v1", newValue: JSON.stringify(value) });
  state.started = () => state.sources.filter((node) => node.started);
  state.actualPulses = () => state.pulses.filter((pulse) => pulse !== 0);
  state.Element = FakeElement;
  state.listenerCount = () => listeners.size + documentListeners.size;
  return state;
}

test("feedback can be imported and called during server rendering", async () => {
  const feedback = await load();
  assert.doesNotThrow(() => feedback.playFeedback("complete"));
  assert.doesNotThrow(() => feedback.unlockFeedback());
  assert.equal(feedback.getServerFeedbackPreferences(), feedback.DEFAULT_FEEDBACK);
  assert.deepEqual(
    feedback.parseFeedbackPreferences({ sound: "false", volume: NaN }),
    feedback.DEFAULT_FEEDBACK,
  );
  assert.equal(feedback.parseFeedbackPreferences({ volume: 200 }).volume, 1);
  assert.equal(feedback.parseFeedbackPreferences({ volume: -1 }).volume, 0);
});

test("navigation uses the soft tap while checkoffs keep their distinct pop", async (t) => {
  const state = browser(t);
  const feedback = await load();
  const dispose = feedback.initializeFeedback();
  await flush();
  assert.equal(state.fetches.length, 3);
  assert.equal(state.contexts.length, 0);
  assert.equal(state.started().length, 0);
  state.emit("pointerdown", { pointerType: "touch" });
  await flush();
  assert.equal(state.started().length, 0);
  state.emit("click", { target: new state.Element("a") });
  await flush();
  assert.equal(state.started().length, 1);
  assert.equal(state.started().at(-1).buffer.clip, 1);
  state.emit("click", { target: new state.Element("button") });
  state.emit("click", { target: new state.Element("button") });
  state.emit("change", { target: new state.Element("select") });
  await flush();
  assert.equal(state.started().length, 2);
  const checkbox = new state.Element("input", "checkbox");
  checkbox.checked = true;
  state.emit("click", { target: checkbox });
  state.emit("change", { target: checkbox });
  await flush();
  assert.equal(state.started().length, 3);
  assert.equal(state.started().at(-1).buffer.clip, 2);
  assert.equal(state.actualPulses().length, 5);
  const text = new state.Element("input", "text");
  state.emit("change", { target: text });
  state.emit("click", { target: new state.Element(), isTrusted: false });
  await flush();
  assert.equal(state.started().length, 3);
  const silent = new state.Element();
  silent.silent = true;
  assert.equal(feedback.feedbackForControl(silent), null);
  const disabled = new state.Element();
  disabled.disabled = true;
  assert.equal(feedback.feedbackForControl(disabled), null);
  dispose();
  assert.equal(state.listenerCount(), 0);
  assert.ok(state.started().at(-1).stopped);
});

test("sound and haptics are independent, preferences sync and mouse/keyboard do not vibrate", async (t) => {
  const state = browser(t);
  const feedback = await load();
  const dispose = feedback.initializeFeedback();
  state.cleanup = dispose;
  state.emit("pointerdown", { pointerType: "mouse" });
  await flush();
  state.emit("click", { target: new state.Element() });
  await flush();
  assert.equal(state.actualPulses().length, 0);
  state.emit("pointerdown", { pointerType: "touch" });
  feedback.updateFeedbackPreferences({ sound: false });
  feedback.playFeedback("complete");
  await flush();
  assert.equal(state.started().length, 1);
  assert.deepEqual(state.actualPulses().at(-1), [12, 35, 18]);
  assert.equal(JSON.parse(state.stored).sound, false);
  feedback.updateFeedbackPreferences({ haptics: false });
  const count = state.actualPulses().length;
  state.now += 100;
  feedback.playFeedback("complete");
  assert.equal(state.actualPulses().length, count);
  state.storage({ sound: true, haptics: false, volume: 0.7 });
  state.emit("keydown");
  feedback.playFeedback("complete");
  await flush();
  assert.equal(state.started().length, 2);
  assert.equal(state.actualPulses().length, count);
  assert.equal(feedback.getFeedbackPreferences().volume, 0.7);
});

test("hidden apps stop playback and do not resume until a foreground gesture", async (t) => {
  const state = browser(t);
  const feedback = await load();
  const dispose = feedback.initializeFeedback();
  state.cleanup = dispose;
  state.emit("pointerdown", { pointerType: "touch" });
  await flush();
  feedback.playFeedback("complete");
  await flush();
  assert.equal(state.started().length, 1);
  document.hidden = true;
  state.emit("visibilitychange");
  assert.equal(state.contexts[0].state, "suspended");
  assert.equal(state.started()[0].stopped, true);
  const pulses = state.actualPulses().length;
  feedback.playFeedback("complete");
  await flush();
  assert.equal(state.actualPulses().length, pulses);
  document.hidden = false;
  state.emit("visibilitychange");
  assert.equal(state.contexts[0].state, "suspended");
  state.emit("pointerdown", { pointerType: "touch" });
  assert.equal(state.contexts[0].state, "running");
  assert.equal(state.started().length, 1);
});

test("slow decoding, muted pending sounds and rapid clicks never produce stale bursts", async (t) => {
  const state = browser(t, { deferDecode: true });
  const feedback = await load();
  const dispose = feedback.initializeFeedback();
  state.cleanup = dispose;
  state.emit("pointerdown", { pointerType: "touch" });
  await flush();
  feedback.playFeedback("check");
  state.now += 300;
  state.pendingDecodes.splice(0).forEach((resolve) => resolve());
  await flush();
  assert.equal(state.started().length, 0);
  feedback.playFeedback("check");
  feedback.playFeedback("check");
  feedback.playFeedback("complete");
  await flush();
  assert.equal(state.started().length, 1);
  assert.equal(state.started()[0].buffer.clip, 3);
  state.now += 100;
  feedback.playFeedback("check");
  feedback.updateFeedbackPreferences({ sound: false, haptics: false });
  await flush();
  assert.equal(state.started().length, 1);
  assert.ok(state.started()[0].stopped);
});

for (const options of [
  { denyAudio: true, noVibration: true },
  { noAudio: true, desktop: true, blockStorage: true },
  { html: true },
  { offline: true },
]) {
  test(`unavailable capabilities fail quietly: ${JSON.stringify(options)}`, async (t) => {
    const state = browser(t, options);
    const feedback = await load();
    const dispose = feedback.initializeFeedback();
    state.cleanup = dispose;
    state.emit("pointerdown", { pointerType: "touch" });
    assert.doesNotThrow(() => feedback.playFeedback("complete"));
    await flush();
    assert.equal(state.started().length, 0);
    assert.doesNotThrow(() => feedback.updateFeedbackPreferences({ sound: false }));
    if (options.noVibration || options.desktop) assert.equal(feedback.supportsHaptics(), false);
    if (options.html) assert.equal(state.decodeCount, 0);
  });
}

test("all three compact sound assets ship in the installed-app offline shell", async () => {
  const { FEEDBACK_ASSETS } = await load();
  const worker = await fs.readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  let bytes = 0;
  for (const path of Object.values(FEEDBACK_ASSETS)) {
    const file = await fs.readFile(new URL(`../public${path}`, import.meta.url));
    assert.ok(file.length > 500);
    bytes += file.length;
    assert.ok(worker.includes(`"${path}"`));
  }
  assert.ok(bytes < 20000, `${bytes} bytes of sounds`);
});
