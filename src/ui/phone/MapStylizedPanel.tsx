import type { ReactElement } from 'react';
import type { GameAction, GameState, RegistryBundle } from '../../core/types.ts';
import { TokyoCityMapCanvas } from '../map/TokyoCityMapCanvas.tsx';

/**
 * In-Phone City Map & Location Transit App (`地圖`).
 * Wraps the unified `TokyoCityMapCanvas` (`L0 <-> L2` Dual-LOD) inside Phone viewport padding.
 */
export function MapStylizedPanel({
  state,
  registries,
  onDispatch,
  focusVenueId,
  focusNonce = 0,
  onTravelComplete,
}: {
  state: GameState;
  registries: RegistryBundle;
  onDispatch: (action: GameAction) => void;
  focusVenueId?: string | null;
  focusNonce?: number;
  onTravelComplete?: () => void;
}): ReactElement {
  return (
    <div className="relative h-full overflow-hidden flex flex-col px-3.5 pt-2 pb-3.5">
      <TokyoCityMapCanvas
        state={state}
        registries={registries}
        onDispatch={onDispatch}
        focusVenueId={focusVenueId}
        focusNonce={focusNonce}
        compact
        onTravelComplete={onTravelComplete}
      />
    </div>
  );
}
