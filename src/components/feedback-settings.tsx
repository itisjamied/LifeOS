import { useEffect, useState, useSyncExternalStore } from "react";
import { Smartphone, Volume2 } from "lucide-react";
import {
  getFeedbackPreferences,
  getServerFeedbackPreferences,
  playFeedback,
  subscribeFeedback,
  supportsHaptics,
  updateFeedbackPreferences,
} from "@/lib/interaction-feedback";

export function FeedbackSettings() {
  const preferences = useSyncExternalStore(
    subscribeFeedback,
    getFeedbackPreferences,
    getServerFeedbackPreferences,
  );
  const [vibrationAvailable, setVibrationAvailable] = useState(false);
  useEffect(() => {
    setVibrationAvailable(supportsHaptics());
  }, []);

  return (
    <section
      className="surface mt-5 space-y-4 p-5"
      aria-labelledby="feedback-heading"
      data-feedback="none"
    >
      <div>
        <h2 id="feedback-heading" className="text-sm font-semibold">
          Sound & touch
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Make each little win feel good. Saved on this device.
        </p>
      </div>
      <label className="flex cursor-pointer items-center gap-3">
        <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="flex-1">
          <span className="block text-sm font-medium">Sounds</span>
          <span className="text-xs text-muted-foreground">Soft pops and completion chimes</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="h-5 w-5 accent-primary"
          checked={preferences.sound}
          onChange={(event) => {
            updateFeedbackPreferences({ sound: event.target.checked });
            if (event.target.checked) playFeedback("check", { haptic: false });
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="feedback-volume" className="text-xs font-medium">
          Volume
        </label>
        <input
          id="feedback-volume"
          type="range"
          min="0"
          max="100"
          step="5"
          className="min-w-20 flex-1 accent-primary disabled:opacity-40"
          value={Math.round(preferences.volume * 100)}
          disabled={!preferences.sound}
          aria-valuetext={`${Math.round(preferences.volume * 100)} percent`}
          onChange={(event) =>
            updateFeedbackPreferences({ volume: Number(event.target.value) / 100 })
          }
        />
        <button
          type="button"
          className="calendar-button text-xs"
          disabled={!preferences.sound || preferences.volume === 0}
          onClick={() => playFeedback("complete", { haptic: false })}
        >
          Try sound
        </button>
      </div>
      <div className="border-t border-border pt-4">
        <label
          className={`flex items-center gap-3 ${vibrationAvailable ? "cursor-pointer" : "opacity-60"}`}
        >
          <Smartphone className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="flex-1">
            <span className="block text-sm font-medium">Touch feedback</span>
            <span id="haptics-description" className="text-xs text-muted-foreground">
              {vibrationAvailable
                ? "Gentle vibration for taps and checkmarks"
                : "Web vibration isn’t available on this device"}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="h-5 w-5 accent-primary"
            aria-describedby="haptics-description"
            disabled={!vibrationAvailable}
            checked={vibrationAvailable && preferences.haptics}
            onChange={(event) => {
              updateFeedbackPreferences({ haptics: event.target.checked });
              if (event.target.checked) playFeedback("check", { sound: false, haptic: true });
            }}
          />
        </label>
        {vibrationAvailable && (
          <button
            type="button"
            className="calendar-button mt-3 text-xs"
            disabled={!preferences.haptics}
            onClick={() => playFeedback("complete", { sound: false, haptic: true })}
          >
            Try vibration
          </button>
        )}
      </div>
    </section>
  );
}
