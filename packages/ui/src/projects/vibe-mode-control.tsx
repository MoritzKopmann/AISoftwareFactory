import type { VibeModeDescription } from './describe-project-settings.js';

type VibeModeControlProps = {
  readonly description: VibeModeDescription;
  readonly onToggle: () => void;
};

export function VibeModeControl({ description, onToggle }: VibeModeControlProps) {
  const { on, statusLabel, action, error } = description;
  return (
    <div className="ctl">
      <button
        className="switch"
        type="button"
        role="switch"
        aria-label="Vibe mode"
        aria-checked={on}
        aria-disabled={action.saving ? 'true' : undefined}
        onClick={() => {
          if (!action.saving) onToggle();
        }}
      >
        <span className="switch-track" aria-hidden="true"></span>
        <span>Vibe mode</span>
        <span className="switch-state">
          {action.saving ? (
            <>
              <span className="shape pulse acc" aria-hidden="true">
                ●
              </span>{' '}
              {action.label}
            </>
          ) : (
            statusLabel
          )}
        </span>
      </button>
      {error !== undefined && (
        <div className="err" role="alert">
          <span className="shape" aria-hidden="true">
            ■
          </span>
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}
