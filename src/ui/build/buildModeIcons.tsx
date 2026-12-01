import type { ReactElement } from 'react';

interface BuildIconProps {
  size?: number;
  className?: string;
}

export function SelectCursorIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5 3.5 14.5 10l-4.4 1.1-2.1 4.4L5 3.5Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

export function ChairPropIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5.5 10V6.2A2.2 2.2 0 0 1 7.7 4h4.6a2.2 2.2 0 0 1 2.2 2.2V10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M3.5 10h13v3.5h-13V10ZM5.5 13.5V16M14.5 13.5V16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RoomRectIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="3.5" y="4.5" width="13" height="11" rx="1.6" stroke="currentColor" strokeWidth="1.75" />
      <path d="M10 4.5v11M3.5 10h13" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 2" />
    </svg>
  );
}

export function WallLineIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4 15.5V7l6-3 6 3v8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 4v11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function OpeningDoorWindowIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4 16V4.5h7V16M11 4.5h5v7h-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="10.5" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function WindowPaneIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="3.5" y="4.5" width="13" height="11" rx="1.2" stroke="currentColor" strokeWidth="1.75" />
      <path d="M10 4.5v11" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function DoorPaneIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5.5 16.5V4a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v12.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="10" r="1" fill="currentColor" />
    </svg>
  );
}

export function DemolishHammerIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="m11.5 4.5 4 4-2.5 2.5-4-4 2.5-2.5ZM9.5 9.5 4 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PaintRollerIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="3.5" width="10.5" height="4.5" rx="1.3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M14.5 5.8h1.8v4.2L10 11.5v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WallDownIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M3.5 14.5h13v2h-13v-2ZM10 4v7.5m0 0-3-3m3 3 3-3" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WallAutoIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M3.5 13V5.5L10 3v10M10 13l6.5 2.5V12L10 9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WallUpIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4 16V5l6-2.2L16 5v11M10 2.8V16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WallPartitionIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="3.5" y="4.5" width="13" height="11" rx="1.4" stroke="currentColor" strokeWidth="1.65" />
      <path d="M10 4.5v4.5m0 3.5v3" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

export function SunriseIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M3 15h14M6 15a4 4 0 0 1 8 0M10 5.5v2M5.5 7.8l1.4 1.4M14.5 7.8l-1.4 1.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function SunNoonIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="3.4" stroke="currentColor" strokeWidth="1.7" />
      <path d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SunsetIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M3 14h14M6 14a4 4 0 0 1 8 0M4.5 16.5h11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function MoonNightIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M14.8 12.2A5.8 5.8 0 0 1 7.8 5.2a5.8 5.8 0 1 0 7 7Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

export function ResetArcIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5 7.5A6 6 0 1 1 5.4 13M5 4.2v3.5h3.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SlidersTuneIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4 6h12M4 14h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="8" cy="6" r="2" fill="currentColor" />
      <circle cx="12.5" cy="14" r="2" fill="currentColor" />
    </svg>
  );
}

export function ConfirmCheckIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="m4.5 10.2 3.8 3.8 7.2-7.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RotateCwIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M15.2 7.5A5.8 5.8 0 1 0 14.8 13M15.5 4.2v3.5H12" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MoveDragIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M10 3.5v13M3.5 10h13M10 3.5 8 5.5m2-2 2 2M10 16.5l-2-2m2 2 2-2M3.5 10l2-2m-2 2 2 2M16.5 10l-2-2m2 2-2 2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TrashRemoveIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4.5 6h11M7.5 6V4.2h5V6M6.5 6l.7 9.8h5.6L13.5 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CancelCloseIcon({ size = 15, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" stroke="currentColor" strokeWidth="2.0" strokeLinecap="round" />
    </svg>
  );
}

export function UndoStepIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M7.5 6.8H3.8V3.2M4.2 6.8a6.2 6.2 0 1 1-.8 6.4"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RedoStepIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M12.5 6.8h3.7V3.2M15.8 6.8a6.2 6.2 0 1 0 .8 6.4"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HomePresetGridIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="3.2" y="3.2" width="5.8" height="5.8" rx="1.3" stroke="currentColor" strokeWidth="1.65" />
      <rect x="11" y="3.2" width="5.8" height="5.8" rx="1.3" stroke="currentColor" strokeWidth="1.65" />
      <rect x="3.2" y="11" width="13.6" height="5.8" rx="1.3" stroke="currentColor" strokeWidth="1.65" />
    </svg>
  );
}

export function BuildHammerBadgeIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M11.2 5.4 14.2 2.5l3.3 3.3-2.9 2.9-3.4-3.3Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M12.5 7.4 4.1 15.9a1.2 1.2 0 0 1-1.7-1.7l8.5-8.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function EditPencilIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M12.8 4.2 15.8 7.2 7.2 15.8H4.2v-3l8.6-8.6Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="m11.1 5.9 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SwapOpeningIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4.5 7h11m0 0-2.5-2.5M15.5 7 13 9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.5 13h-11m0 0 2.5-2.5M4.5 13l2.5 2.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CloneIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="7" y="7" width="9.5" height="9.5" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M5 12.8H4.5A1.5 1.5 0 0 1 3 11.3V4.5A1.5 1.5 0 0 1 4.5 3h6.8a1.5 1.5 0 0 1 1.5 1.5V5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LockGuardIcon({ size = 14, className = '' }: BuildIconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="4.5" y="9" width="11" height="7.5" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M7 9V6.8a3 3 0 1 1 6 0V9"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
