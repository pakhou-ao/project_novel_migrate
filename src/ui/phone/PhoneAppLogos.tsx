import type { ReactElement } from 'react';
import type { CalendarSnapshot } from '../../core/types.ts';
import type { PhoneAppIconKind } from '../primitives/VectorIcons.tsx';

/**
 * Tier-1 Micro Status Bar Glyphs (`<= 16px`, flat crisp shapes per UI_STANDARD Rule 7).
 */
export function SignalBarsMicroSvg({ size = 14 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 18 14" fill="currentColor" aria-hidden="true">
      <rect x="1.5" y="9" width="2.5" height="3.5" rx="0.8" />
      <rect x="5.5" y="6.5" width="2.5" height="6" rx="0.8" />
      <rect x="9.5" y="4" width="2.5" height="8.5" rx="0.8" />
      <rect x="13.5" y="1.5" width="2.5" height="11" rx="0.8" opacity="0.32" />
    </svg>
  );
}

export function WifiMicroSvg({ size = 14 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 18 14" fill="none" aria-hidden="true">
      <path d="M2.2 5.2a10.5 10.5 0 0 1 13.6 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M5 8.1a6.5 6.5 0 0 1 8 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="9" cy="11.2" r="1.25" fill="currentColor" />
    </svg>
  );
}

export function BatteryMicroSvg({ size = 20 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={13} viewBox="0 0 26 14" fill="none" aria-hidden="true">
      <rect x="1" y="2" width="20.5" height="10" rx="2.8" stroke="currentColor" strokeWidth="1.35" opacity="0.6" />
      <rect x="2.8" y="3.8" width="14.2" height="6.4" rx="1.4" fill="currentColor" />
      <path d="M23 5v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

/**
 * Tier-2 Crisp Flat + Clean-Gradient Squircle App Logos (`UI_STANDARD` Rule 7).
 * - Zero `<radialGradient>` white fog overlays
 * - Zero muddy dark bottom-stop colors or blurred inner shadows
 * - Razor-sharp boundaries + pure adjacent-hue linear gradients + rich flat geometry
 */
export function AppLogoSquircleSvg({
  kind,
  size = 60,
}: {
  kind: PhoneAppIconKind;
  size?: number;
}): ReactElement {
  switch (kind) {
    case 'messages':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-messages-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#56C9CC" />
              <stop offset="100%" stopColor="#2F8EA8" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-messages-bg)" />
          {/* Crisp flat back conversation bubble */}
          <path
            d="M25 18.5c0-2.5 2-4.5 4.5-4.5h16c2.5 0 4.5 2 4.5 4.5v10c0 2.5-2 4.5-4.5 4.5h-3v4.2l-5-4.2h-8c-2.5 0-4.5-2-4.5-4.5v-10Z"
            fill="#B8F1F2"
          />
          {/* Crisp solid white primary chat bubble */}
          <path
            d="M14 27c0-3.3 2.7-6 6-6h18c3.3 0 6 2.7 6 6v11c0 3.3-2.7 6-6 6H27.4l-6.6 5.2V44H20c-3.3 0-6-2.7-6-6V27Z"
            fill="#FFFFFF"
          />
          {/* Crisp geometric dot accents */}
          <circle cx="23.5" cy="32.5" r="2.2" fill="#2F8EA8" />
          <circle cx="29" cy="32.5" r="2.2" fill="#46AEC0" />
          <rect x="33" y="30.6" width="5.5" height="3.8" rx="1.9" fill="#56C9CC" />
        </svg>
      );

    case 'calendar':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-cal-paper" x1="32" y1="0" x2="32" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#EFF4F7" />
            </linearGradient>
            <linearGradient id="nagi-flat-cal-top" x1="0" y1="0" x2="64" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F47169" />
              <stop offset="100%" stopColor="#DE4C54" />
            </linearGradient>
            <clipPath id="nagi-flat-cal-clip">
              <rect x="0.5" y="0.5" width="63" height="63" rx="15" />
            </clipPath>
          </defs>
          <g clipPath="url(#nagi-flat-cal-clip)">
            <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-cal-paper)" />
            <rect x="0" y="0" width="64" height="19.5" fill="url(#nagi-flat-cal-top)" />
            {/* Crisp flat binder pins */}
            <rect x="17.5" y="6.5" width="4.2" height="8" rx="2.1" fill="#FFFFFF" />
            <rect x="42.3" y="6.5" width="4.2" height="8" rx="2.1" fill="#FFFFFF" />
            {/* Minimal flat weekday strips */}
            <rect x="17.5" y="27" width="6.5" height="3.2" rx="1.6" fill="#F0A854" />
            <rect x="26.5" y="27" width="11" height="3.2" rx="1.6" fill="#C9D7DF" />
            <rect x="40" y="27" width="6.5" height="3.2" rx="1.6" fill="#C9D7DF" />
            {/* Razor-sharp geometric 01 numerals */}
            <path
              d="M19.5 39.5c0-2.6 2-4.5 4.6-4.5s4.6 1.9 4.6 4.5v8.2c0 2.6-2 4.5-4.6 4.5s-4.6-1.9-4.6-4.5v-8.2Zm3.3 0v8.2c0 .8.5 1.4 1.3 1.4s1.3-.6 1.3-1.4v-8.2c0-.8-.5-1.4-1.3-1.4s-1.3.6-1.3 1.4Z"
              fill="#1E2C34"
            />
            <path d="M35.5 38.4 40 35.2h2.9V52h-3.4V39.6l-2.6 1.7-1.4-2.9Z" fill="#1E2C34" />
            {/* Warm coral corner dot */}
            <circle cx="48.5" cy="48.5" r="2.8" fill="#F0A854" />
          </g>
        </svg>
      );

    case 'salon':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-salon-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F5C576" />
              <stop offset="100%" stopColor="#E19249" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-salon-bg)" />
          {/* Crisp flat architectural roof chevron */}
          <path d="M13 24.5 32 13l19 11.5" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          {/* Top noren beam */}
          <rect x="17" y="26.2" width="30" height="3.2" rx="1.6" fill="#FFE6B8" />
          {/* 3 razor-sharp noren panels */}
          <rect x="17.5" y="30.8" width="8.6" height="16.5" rx="2.2" fill="#FFFFFF" />
          <rect x="27.7" y="30.8" width="8.6" height="16.5" rx="2.2" fill="#FFF3DD" />
          <rect x="37.9" y="30.8" width="8.6" height="16.5" rx="2.2" fill="#FFFFFF" />
          {/* Crisp botanical oil drop cutout & accent */}
          <path d="M32 34.5c-2.2 3-3.5 5-3.5 6.8a3.5 3.5 0 0 0 7 0c0-1.8-1.3-3.8-3.5-6.8Z" fill="#E19249" />
          <rect x="22" y="49.8" width="20" height="2.6" rx="1.3" fill="#FFFFFF" />
        </svg>
      );

    case 'inventory':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-bag-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5DC6A0" />
              <stop offset="100%" stopColor="#329478" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-bag-bg)" />
          {/* Crisp flat arch handle */}
          <path d="M24 23.5v-3a8 8 0 0 1 16 0v3" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" />
          {/* Crisp geometric potion vial peeking */}
          <rect x="37.5" y="17.5" width="5.5" height="7" rx="1.6" fill="#FFD97D" />
          <rect x="38.6" y="15" width="3.3" height="2.6" rx="0.8" fill="#F29E4C" />
          {/* Razor-sharp solid white bag body */}
          <rect x="14.5" y="24" width="35" height="26.5" rx="6.5" fill="#FFFFFF" />
          {/* Sharp mint top flap */}
          <path d="M14.5 28.5a4.5 4.5 0 0 1 4.5-4.5h26a4.5 4.5 0 0 1 4.5 4.5v5.5a4.5 4.5 0 0 1-4.5 4.5H19a4.5 4.5 0 0 1-4.5-4.5v-5.5Z" fill="#C2F1E0" />
          {/* Crisp golden geometric buckle */}
          <rect x="28" y="34" width="8" height="8.5" rx="2.4" fill="#F4BE58" />
          <circle cx="32" cy="38.2" r="1.5" fill="#FFFFFF" />
        </svg>
      );

    case 'contacts':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-con-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#72A9DF" />
              <stop offset="100%" stopColor="#4677BA" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-con-bg)" />
          {/* Crisp flat colored index tabs */}
          <rect x="44" y="17.5" width="6.5" height="8" rx="2" fill="#F48A79" />
          <rect x="44" y="28" width="6.5" height="8" rx="2" fill="#63CAA6" />
          <rect x="44" y="38.5" width="6.5" height="8" rx="2" fill="#F6C868" />
          {/* Sharp solid white card */}
          <rect x="14" y="14" width="32.5" height="36" rx="5.5" fill="#FFFFFF" />
          {/* Clean pastel spine strip */}
          <rect x="17.5" y="14" width="2.5" height="36" fill="#DCE9F6" />
          {/* Sharp cobalt avatar motif */}
          <circle cx="32" cy="26.5" r="5.5" fill="#4677BA" />
          <path d="M23 43.2c1-4.8 4.4-7.4 9-7.4s8 2.6 9 7.4H23Z" fill="#4677BA" />
        </svg>
      );

    case 'tasks':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-task-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F5957D" />
              <stop offset="100%" stopColor="#DC5E67" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-task-bg)" />
          {/* Crisp solid white clipboard sheet */}
          <rect x="16.5" y="15.5" width="31" height="35.5" rx="5.5" fill="#FFFFFF" />
          {/* Sharp warm gold clip */}
          <rect x="25" y="12" width="14" height="6.2" rx="2.4" fill="#FFD97D" />
          <circle cx="32" cy="14.5" r="1.4" fill="#DC5E67" />
          {/* Clean flat task bars */}
          <rect x="22" y="25.5" width="20" height="3.2" rx="1.6" fill="#E3EAEF" />
          <rect x="22" y="33" width="13.5" height="3.2" rx="1.6" fill="#E3EAEF" />
          <rect x="22" y="40.5" width="10" height="3.2" rx="1.6" fill="#EFF3F6" />
          {/* Crisp emerald confirmation seal */}
          <circle cx="42.5" cy="42.5" r="8.2" fill="#38A882" stroke="#FFFFFF" strokeWidth="2" />
          <path d="m39 42.5 2.4 2.4 4.8-5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'map':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-map-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#55BCE0" />
              <stop offset="100%" stopColor="#2E85A3" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-map-bg)" />
          {/* Crisp 3-panel folded map geometry */}
          <path d="M12.5 19.5 25 14.5v31l-12.5 5v-31Z" fill="#FFFFFF" />
          <path d="M25 14.5 39 19.5v31l-14-5v-31Z" fill="#DDF4FA" />
          <path d="M39 19.5 51.5 14.5v31L39 50.5v-31Z" fill="#FFFFFF" />
          {/* Emerald canal/park patch */}
          <path d="M15.5 26.5 25 22.8v9.5l-9.5 3.6v-9.4Z" fill="#6FD2AE" />
          {/* Clean transit route ribbon */}
          <path d="M16 40c5.5-2.2 10-8.2 16-6.8 5.2 1.2 9.5-3.2 15.5-6" stroke="#F4BE58" strokeWidth="3.2" strokeLinecap="round" />
          {/* Razor-sharp coral location pin */}
          <path
            d="M36 16.5c-4.7 0-8.5 3.7-8.5 8.3 0 6 8.5 14.7 8.5 14.7s8.5-8.7 8.5-14.7c0-4.6-3.8-8.3-8.5-8.3Z"
            fill="#ED666F"
            stroke="#FFFFFF"
            strokeWidth="2"
          />
          <circle cx="36" cy="24.8" r="3" fill="#FFFFFF" />
        </svg>
      );

    case 'health':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-health-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F58B82" />
              <stop offset="100%" stopColor="#D85868" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-health-bg)" />
          {/* Crisp porcelain circular vitality ring */}
          <circle cx="32" cy="32" r="20.5" fill="none" stroke="#FFB8BF" strokeWidth="2.8" />
          <path d="M32 11.5a20.5 20.5 0 0 1 19 13" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" />
          {/* Crisp solid white heart silhouette */}
          <path
            d="M32 45.8s-12-7.5-14.2-15.4a8.2 8.2 0 0 1 14.2-7.2 8.2 8.2 0 0 1 14.2 7.2c-2.2 7.9-14.2 15.4-14.2 15.4Z"
            fill="#FFFFFF"
          />
          {/* Clean coral EKG pulse line */}
          <path
            d="M21.5 31.8h4.5l2.5-5.2 4.1 9.6 2.8-6 2.4 1.6h4.7"
            stroke="#D85868"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="43.5" cy="31.8" r="1.8" fill="#5AC49E" />
        </svg>
      );

    case 'saves':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-saves-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6AD0D6" />
              <stop offset="100%" stopColor="#459EB6" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-saves-bg)" />
          {/* Crisp slanted archival card base */}
          <path
            d="M15 16.5A4.5 4.5 0 0 1 19.5 12H41l8 8v27.5a4.5 4.5 0 0 1-4.5 4.5h-25a4.5 4.5 0 0 1-4.5-4.5v-31Z"
            fill="#FFFFFF"
          />
          {/* Coral bookmark fold tab */}
          <path d="M41 12v5.2A2.8 2.8 0 0 0 43.8 20H49l-8-8Z" fill="#F59B8F" />
          {/* Gold metallic memory contact strip */}
          <rect x="20" y="15.5" width="16" height="9" rx="2.5" fill="#FFE8BC" />
          <rect x="22.4" y="17.3" width="2.8" height="5.4" rx="1" fill="#E6A15C" />
          <rect x="26.8" y="17.3" width="2.8" height="5.4" rx="1" fill="#E6A15C" />
          <rect x="31.2" y="17.3" width="2.8" height="5.4" rx="1" fill="#E6A15C" />
          {/* Inner cream record label window */}
          <rect x="19.5" y="29" width="25" height="17" rx="3.5" fill="#EAF6F9" />
          <rect x="23" y="33.2" width="14" height="2.8" rx="1.4" fill="#6AD0D6" />
          <rect x="23" y="38.5" width="9.5" height="2.8" rx="1.4" fill="#B5DFEA" />
          {/* Mint verified save check badge */}
          <circle cx="44" cy="44" r="8" fill="#6CD0B0" stroke="#FFFFFF" strokeWidth="2.2" />
          <path d="m40.6 44 2.2 2.2 4.4-4.5" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'settings':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-settings-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9BAFE8" />
              <stop offset="100%" stopColor="#6A82CC" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-settings-bg)" />
          {/* Soft white iOS control center plate */}
          <rect x="12" y="13" width="40" height="38" rx="10" fill="#FFFFFF" />
          {/* Top active pastel switch pill */}
          <rect x="17" y="18" width="16" height="8" rx="4" fill="#6CD0B0" />
          <circle cx="29" cy="22" r="2.8" fill="#FFFFFF" />
          {/* Top-right sound chime bars */}
          <rect x="37" y="19.5" width="2.8" height="5" rx="1.4" fill="#9BAFE8" />
          <rect x="41.4" y="17.8" width="2.8" height="8.4" rx="1.4" fill="#6A82CC" />
          <rect x="45.8" y="20" width="2.4" height="4" rx="1.2" fill="#B9C7F2" />
          {/* Middle precision fader track + warm gold knob */}
          <rect x="17" y="31" width="30" height="4" rx="2" fill="#EAEFFA" />
          <rect x="17" y="31" width="19" height="4" rx="2" fill="#F4BE58" />
          <circle cx="36" cy="33" r="4.2" fill="#FFFFFF" stroke="#F4BE58" strokeWidth="2.4" />
          {/* Bottom precision fader track + coral voice knob */}
          <rect x="17" y="40.5" width="30" height="4" rx="2" fill="#EAEFFA" />
          <rect x="17" y="40.5" width="11" height="4" rx="2" fill="#F58B82" />
          <circle cx="28" cy="42.5" r="4.2" fill="#FFFFFF" stroke="#F58B82" strokeWidth="2.4" />
        </svg>
      );

    case 'sims':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-flat-sims-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5CD1C8" />
              <stop offset="100%" stopColor="#3B93B8" />
            </linearGradient>
            <linearGradient id="nagi-flat-sims-mirror" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E6F5F8" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="url(#nagi-flat-sims-bg)" />
          {/* Sleek full-length mirror bezel & inner glass */}
          <rect x="15" y="10" width="32" height="44" rx="10" fill="#B8EDE9" />
          <rect x="17.5" y="12.5" width="27" height="39" rx="7.5" fill="url(#nagi-flat-sims-mirror)" />
          {/* Left mirror bezel calibration ticks */}
          <rect x="19.5" y="20" width="3.5" height="1.8" rx="0.9" fill="#5BBCC4" />
          <rect x="19.5" y="25" width="5" height="1.8" rx="0.9" fill="#3B93B8" />
          <rect x="19.5" y="30" width="3.5" height="1.8" rx="0.9" fill="#5BBCC4" />
          <rect x="19.5" y="35" width="5" height="1.8" rx="0.9" fill="#3B93B8" />
          {/* Stylized mannequin head & sculpted torso silhouette */}
          <circle cx="32.5" cy="22.5" r="5" fill="#3B93B8" />
          <path
            d="M23 43.5c.6-6.2 4.3-10.5 9.5-10.5s8.9 4.3 9.5 10.5c.1 1.2-.8 2.2-2 2.2H25c-1.2 0-2.1-1-2-2.2Z"
            fill="#3B93B8"
          />
          {/* Waist & shoulder calibration contour lines */}
          <path d="M26.5 37.5h12" stroke="#9EE6DF" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M25 16.5l5.5-2" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
          {/* Warm gold diamond sparkle accent */}
          <path
            d="m49 12 2 4.8L55.8 18.8 51 20.8 49 25.6l-2-4.8-4.8-2 4.8-2L49 12Z"
            fill="#FDE68A"
          />
        </svg>
      );
  }
}

/**
 * Merged Weather x Time Graphic Hero Card for Phone Home Screen (`UI_STANDARD` Rule 10 candidate).
 * Renders crisp Flat + Clean-Gradient dynamic sky vector art responding live to `clock.weather` & `clock.skyIcon`.
 */
export function WeatherClockHeroCard({
  clock,
  onOpenCalendar,
}: {
  clock: CalendarSnapshot;
  onOpenCalendar: () => void;
}): ReactElement {
  const isNight = clock.skyIcon === 'moon';
  const tempByWeather: Record<CalendarSnapshot['weather'], string> = {
    clear: isNight ? '15°' : '21°',
    cloudy: isNight ? '13°' : '17°',
    rain: '14°',
    snow: '2°',
  };
  const labelByWeather: Record<CalendarSnapshot['weather'], string> = {
    clear: isNight ? '夜晴' : '晴朗',
    cloudy: '多雲',
    rain: '微雨',
    snow: '降雪',
  };

  const gradientColors = (() => {
    if (isNight && clock.weather === 'clear') return ['#35517A', '#587CA8'];
    switch (clock.weather) {
      case 'clear':
        return ['#49AFCE', '#8AD3E6'];
      case 'cloudy':
        return ['#759EB4', '#AFC8D6'];
      case 'rain':
        return ['#4B7B99', '#77A4BD'];
      case 'snow':
        return ['#7198C2', '#B2CDE8'];
    }
  })();

  return (
    <button
      type="button"
      onClick={onOpenCalendar}
      className="relative w-full h-[132px] rounded-[24px] overflow-hidden text-left cursor-pointer transition-transform active:scale-[0.99] shadow-[0_6px_18px_rgba(24,34,50,0.08)]"
      style={{
        background: `linear-gradient(135deg, ${gradientColors[0]} 0%, ${gradientColors[1]} 100%)`,
      }}
      aria-label={`${clock.timeHHMM} ${clock.dateKey}`}
    >
      {/* Crisp Dynamic Vector Sky Artwork */}
      <svg
        viewBox="0 0 340 132"
        fill="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {clock.weather === 'clear' && !isNight && (
          <>
            <circle cx="288" cy="36" r="34" fill="#FFFFFF" fillOpacity="0.16" />
            <circle cx="288" cy="36" r="20" fill="#FFE688" />
            <path
              d="M170 132c14-24 44-34 74-24 14-14 40-16 58-2 16-6 36 4 38 26H170Z"
              fill="#FFFFFF"
              fillOpacity="0.22"
            />
            <path
              d="M206 132c10-16 32-22 52-14 14-10 34-8 48 6 10-2 22 2 34 8H206Z"
              fill="#FFFFFF"
              fillOpacity="0.34"
            />
          </>
        )}

        {clock.weather === 'clear' && isNight && (
          <>
            <path
              d="M294 22a17 17 0 1 0 18 22 14 14 0 0 1-18-22Z"
              fill="#FFE99A"
            />
            <path d="M248 26l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5 2.5-6Z" fill="#FFFFFF" fillOpacity="0.85" />
            <circle cx="222" cy="54" r="2" fill="#FFFFFF" fillOpacity="0.7" />
            <circle cx="268" cy="64" r="1.5" fill="#FFFFFF" fillOpacity="0.6" />
            <path d="M180 132c24-22 64-24 94-10 22-8 46-2 66 10H180Z" fill="#FFFFFF" fillOpacity="0.14" />
          </>
        )}

        {clock.weather === 'cloudy' && (
          <>
            <path
              d="M210 72h96a16 16 0 0 0 2-31.8A24 24 0 0 0 262 32a20 20 0 0 0-38 8 16 16 0 0 0-14 32Z"
              fill="#FFFFFF"
              fillOpacity="0.86"
            />
            <path
              d="M174 132c16-24 46-32 74-20 18-16 48-14 66 4 10-4 20 2 26 16H174Z"
              fill="#FFFFFF"
              fillOpacity="0.28"
            />
          </>
        )}

        {clock.weather === 'rain' && (
          <>
            <path
              d="M218 62h88a14 14 0 0 0 2-27.8A21 21 0 0 0 266 26a18 18 0 0 0-35 7 14 14 0 0 0-13 29Z"
              fill="#E8F4F8"
              fillOpacity="0.92"
            />
            <rect x="234" y="74" width="3" height="16" rx="1.5" transform="rotate(16 234 74)" fill="#FFFFFF" fillOpacity="0.75" />
            <rect x="256" y="72" width="3" height="19" rx="1.5" transform="rotate(16 256 72)" fill="#FFFFFF" fillOpacity="0.85" />
            <rect x="278" y="76" width="3" height="15" rx="1.5" transform="rotate(16 278 76)" fill="#FFFFFF" fillOpacity="0.7" />
            <rect x="298" y="71" width="3" height="18" rx="1.5" transform="rotate(16 298 71)" fill="#FFFFFF" fillOpacity="0.8" />
          </>
        )}

        {clock.weather === 'snow' && (
          <>
            <circle cx="242" cy="36" r="3" fill="#FFFFFF" fillOpacity="0.85" />
            <circle cx="272" cy="26" r="2.2" fill="#FFFFFF" fillOpacity="0.75" />
            <circle cx="302" cy="44" r="3.4" fill="#FFFFFF" fillOpacity="0.9" />
            <circle cx="258" cy="64" r="2.5" fill="#FFFFFF" fillOpacity="0.8" />
            <circle cx="290" cy="76" r="2" fill="#FFFFFF" fillOpacity="0.7" />
            <path d="M172 132c28-26 70-26 102-8 20-10 46-6 66 8H172Z" fill="#FFFFFF" fillOpacity="0.34" />
          </>
        )}
      </svg>

      {/* Clean Editorial Left-Right Time + Weather Typography */}
      <div className="relative z-10 h-full px-5 py-4 flex flex-col justify-between text-white">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-[42px] font-semibold tracking-tight leading-none tabular-nums">
              {clock.timeHHMM}
            </div>
            <div className="mt-1.5 text-[13px] font-medium text-white/90">
              {clock.dateKey} · {clock.weekdayShort}
            </div>
          </div>

          <div className="text-right pt-0.5">
            <div className="text-[26px] font-semibold leading-none tabular-nums">
              {tempByWeather[clock.weather]}
            </div>
            <div className="mt-1 text-[12px] font-semibold text-white/90">
              {labelByWeather[clock.weather]}
            </div>
          </div>
        </div>
      </div>
    </button>
  );
}

/**
 * Bespoke non-image SVG/CSS Salon Reservation Ticket Card (`R03: A` & Calendar pass).
 */
export function CraftedReservationTicketCard({
  dateKey,
  startTime,
  endTime,
  serviceTitle,
  durationMin,
  guestName,
  guestAvatarUrl,
  status,
  compact = false,
}: {
  dateKey: string;
  startTime: string;
  endTime: string;
  serviceTitle: string;
  durationMin: number;
  guestName?: string;
  guestAvatarUrl?: string;
  status: 'pending' | 'accepted' | 'countered' | 'scheduled';
  compact?: boolean;
}): ReactElement {
  const isDone = status === 'accepted' || status === 'scheduled';
  const statusColor = isDone
    ? 'var(--nagi-positive)'
    : status === 'countered'
      ? 'var(--nagi-warm)'
      : 'var(--nagi-accent)';
  const statusLabel =
    status === 'accepted'
      ? '已確認'
      : status === 'countered'
        ? '已改期'
        : status === 'scheduled'
          ? '已排程'
          : '待確認';

  return (
    <div
      className="relative rounded-2xl overflow-hidden shadow-sm border"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.90)',
        borderColor: 'rgba(255, 255, 255, 0.95)',
        color: 'var(--nagi-ink)',
      }}
    >
      <svg
        width="120"
        height="88"
        viewBox="0 0 120 88"
        fill="none"
        className="absolute -top-2 -right-2 pointer-events-none opacity-[0.11]"
        style={{ color: 'var(--nagi-accent)' }}
        aria-hidden="true"
      >
        <circle cx="88" cy="28" r="46" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="88" cy="28" r="34" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="88" cy="28" r="22" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="88" cy="28" r="10" stroke="currentColor" strokeWidth="1.2" />
      </svg>

      <div className={compact ? 'px-3.5 pt-3 pb-2.5 space-y-2' : 'px-4 pt-3.5 pb-3 space-y-2.5'}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: statusColor }} />
            <span>{serviceTitle}</span>
            <span className="opacity-55">· {durationMin}m</span>
          </div>
          <span className="text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
            {dateKey}
          </span>
        </div>

        <div className="flex items-baseline gap-2.5">
          <span className="text-[24px] font-bold tracking-tight tabular-nums leading-none" style={{ color: 'var(--nagi-ink)' }}>
            {startTime}
          </span>
          <svg width="24" height="10" viewBox="0 0 24 10" fill="none" className="opacity-45 shrink-0" aria-hidden="true">
            <path d="M1 5h20m0 0-3.5-3.5M21 5l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-[18px] font-semibold tracking-tight tabular-nums leading-none" style={{ color: 'var(--nagi-ink-secondary)' }}>
            {endTime}
          </span>
        </div>
      </div>

      <div className="relative flex items-center px-3">
        <div className="w-3 h-3 -ml-4.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--nagi-canvas-bg)' }} />
        <div className="flex-1 border-t border-dashed border-slate-900/14 mx-1" />
        <div className="w-3 h-3 -mr-4.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--nagi-canvas-bg)' }} />
      </div>

      <div className="px-3.5 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {guestAvatarUrl && (
            <img
              src={guestAvatarUrl}
              alt={guestName ?? ''}
              className="w-6 h-6 rounded-full object-cover object-top border border-white shrink-0"
            />
          )}
          {guestName && (
            <span className="text-[12px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
              {guestName}
            </span>
          )}
          <span className="text-[11px] font-bold" style={{ color: statusColor }}>
            {statusLabel}
          </span>
        </div>

        <svg width="42" height="14" viewBox="0 0 42 14" fill="currentColor" className="opacity-28 shrink-0" aria-hidden="true">
          <rect x="0" y="2" width="2" height="10" rx="0.5" />
          <rect x="4" y="2" width="1" height="10" />
          <rect x="7" y="2" width="3" height="10" rx="0.5" />
          <rect x="12" y="2" width="1.5" height="10" />
          <rect x="16" y="2" width="2.5" height="10" rx="0.5" />
          <rect x="21" y="2" width="1" height="10" />
          <rect x="24" y="2" width="3" height="10" rx="0.5" />
          <rect x="29" y="2" width="1.5" height="10" />
          <rect x="33" y="2" width="2" height="10" rx="0.5" />
          <rect x="37" y="2" width="4" height="10" rx="0.5" />
        </svg>
      </div>
    </div>
  );
}
