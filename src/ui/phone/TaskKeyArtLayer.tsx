import type { ReactElement } from 'react';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getProtagonistPlaceholderUrls,
  getQuestPhotoPlaceholderUrl,
} from '../assets/assetResolver.ts';

export type TaskArtMode = 'svg_keyart_a' | 'layered_comp_b';

function renderFlatKeyArtSvg(questId: string): ReactElement {
  switch (questId) {
    case 'quest_settle_bedroom':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-loft" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6AA1C9" />
              <stop offset="100%" stopColor="#F2C899" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-loft)" />
          {/* Skylight diagonal beam */}
          <polygon points="180,0 290,0 210,120 115,120" fill="#FFF7E6" fillOpacity="0.24" />
          {/* Slanted loft window frame */}
          <polygon points="188,12 276,12 260,56 172,56" fill="#FFFFFF" fillOpacity="0.22" stroke="#FFFFFF" strokeWidth="2.5" strokeOpacity="0.7" />
          <line x1="232" y1="12" x2="216" y2="56" stroke="#FFFFFF" strokeWidth="2" strokeOpacity="0.7" />
          {/* Warm record & cup silhouette on table */}
          <rect x="0" y="94" width="320" height="26" fill="#4E687A" fillOpacity="0.28" />
          <circle cx="96" cy="84" r="18" fill="#2A3E4C" />
          <circle cx="96" cy="84" r="5" fill="#F2C899" />
          <rect x="218" y="76" width="22" height="18" rx="4" fill="#FFFFFF" />
          <path d="M240 80h5a4 4 0 0 1 0 8h-5" stroke="#FFFFFF" strokeWidth="2.5" />
        </svg>
      );

    case 'quest_restore_basic_room':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-basic" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#52A593" />
              <stop offset="100%" stopColor="#B6E3D5" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-basic)" />
          {/* Crisp Shoji Screen Grid */}
          <rect x="16" y="14" width="96" height="92" rx="4" fill="#FFFFFF" fillOpacity="0.24" stroke="#FFFFFF" strokeWidth="2" strokeOpacity="0.65" />
          <path d="M48 14v92M80 14v92M16 44h96M16 74h96" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.55" />
          {/* Paper Pendant Lantern */}
          <line x1="236" y1="0" x2="236" y2="26" stroke="#FFFFFF" strokeWidth="2" />
          <ellipse cx="236" cy="40" rx="18" ry="14" fill="#FFF7DE" />
          <path d="M222 36h28M222 44h28" stroke="#D4AA68" strokeWidth="1.4" />
          {/* Clean Treatment Bed Silhouette */}
          <rect x="136" y="78" width="144" height="16" rx="5" fill="#FFFFFF" />
          <rect x="142" y="70" width="28" height="10" rx="4" fill="#E3F5EF" />
          <rect x="148" y="94" width="8" height="18" rx="2" fill="#357A6C" />
          <rect x="260" y="94" width="8" height="18" rx="2" fill="#357A6C" />
        </svg>
      );

    case 'quest_first_booked_session':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-booked" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#439BB2" />
              <stop offset="100%" stopColor="#9EDAE6" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-booked)" />
          {/* Split Salon Noren Curtains */}
          <rect x="28" y="0" width="76" height="58" rx="6" fill="#FFFFFF" fillOpacity="0.28" />
          <rect x="112" y="0" width="76" height="58" rx="6" fill="#FFFFFF" fillOpacity="0.18" />
          <rect x="196" y="0" width="76" height="58" rx="6" fill="#FFFFFF" fillOpacity="0.28" />
          {/* Crisp Flat Guest Silhouette + Clock Dial */}
          <circle cx="150" cy="64" r="14" fill="#FFFFFF" />
          <path d="M124 114c3-16 14-24 26-24s23 8 26 24H124Z" fill="#FFFFFF" />
          <circle cx="258" cy="72" r="22" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M258 59v13l9 5" stroke="#439BB2" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'quest_expand_second_room':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-bath" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#47837A" />
              <stop offset="100%" stopColor="#DFC496" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-bath)" />
          {/* Bamboo Spout & Hinoki Tub Silhouette */}
          <rect x="52" y="72" width="176" height="36" rx="8" fill="#FFF9EE" />
          <rect x="52" y="72" width="176" height="10" rx="4" fill="#E8C68E" />
          <path d="M244 28h46v10h-46z" fill="#A9CF9E" />
          <path d="M248 38v28" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.7" />
          {/* Crisp Steam Ribbons + Yuzu */}
          <path d="M104 54c-6-10 6-18 0-28M140 58c-6-10 6-18 0-28M176 54c-6-10 6-18 0-28" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.68" />
          <circle cx="192" cy="68" r="7" fill="#F6C558" />
        </svg>
      );

    case 'quest_redeem_debt_tranche_1':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-debt1" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D7964A" />
              <stop offset="100%" stopColor="#F6D594" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-debt1)" />
          {/* Ascending Geometric Steps */}
          <rect x="28" y="88" width="44" height="32" rx="4" fill="#FFFFFF" fillOpacity="0.28" />
          <rect x="78" y="68" width="44" height="52" rx="4" fill="#FFFFFF" fillOpacity="0.4" />
          <rect x="128" y="48" width="44" height="72" rx="4" fill="#FFFFFF" fillOpacity="0.54" />
          {/* Rolled Contract Document + Seal */}
          <rect x="196" y="24" width="90" height="72" rx="8" fill="#FFFFFF" />
          <rect x="212" y="40" width="58" height="5" rx="2.5" fill="#E5D5BE" />
          <rect x="212" y="52" width="42" height="5" rx="2.5" fill="#E5D5BE" />
          <circle cx="264" cy="76" r="12" fill="#D46962" />
          <path d="m259 76 3.5 3.5 6.5-7" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'quest_full_debt_redemption':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-full" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5887B8" />
              <stop offset="100%" stopColor="#F3B682" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-full)" />
          <circle cx="248" cy="40" r="24" fill="#FFE8A3" />
          <path d="M126 68 180 34l54 34" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="142" y="72" width="76" height="32" rx="4" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M0 104c40-12 80-12 120 0s80 12 120 0 54-10 80 0v16H0v-16Z" fill="#FFFFFF" fillOpacity="0.34" />
        </svg>
      );

    case 'goal_network_builder':
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-net" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6A95CD" />
              <stop offset="100%" stopColor="#B8D2EE" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-net)" />
          {/* City Silhouette */}
          <rect x="18" y="34" width="38" height="86" rx="4" fill="#FFFFFF" fillOpacity="0.22" />
          <rect x="64" y="52" width="46" height="68" rx="4" fill="#FFFFFF" fillOpacity="0.18" />
          <rect x="242" y="26" width="54" height="94" rx="4" fill="#FFFFFF" fillOpacity="0.22" />
          {/* 3 Clean Client Silhouettes */}
          <circle cx="136" cy="58" r="11" fill="#FFFFFF" fillOpacity="0.82" />
          <path d="M118 102c2-12 10-18 18-18s16 6 18 18h-36Z" fill="#FFFFFF" fillOpacity="0.82" />
          <circle cx="182" cy="52" r="13" fill="#FFFFFF" />
          <path d="M160 104c3-14 12-22 22-22s19 8 22 22h-44Z" fill="#FFFFFF" />
          <circle cx="226" cy="60" r="10" fill="#FFFFFF" fillOpacity="0.78" />
          <path d="M210 102c2-11 8-17 16-17s14 6 16 17h-32Z" fill="#FFFFFF" fillOpacity="0.78" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 320 120" fill="none" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="nagi-ka-multi" x1="0" y1="0" x2="320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#DE7E78" />
              <stop offset="100%" stopColor="#F5C99D" />
            </linearGradient>
          </defs>
          <rect width="320" height="120" fill="url(#nagi-ka-multi)" />
          {/* 3 Arched Suite Portals */}
          <rect x="52" y="34" width="58" height="86" rx="29" fill="#FFFFFF" fillOpacity="0.78" />
          <rect x="131" y="22" width="58" height="98" rx="29" fill="#FFFFFF" />
          <rect x="210" y="34" width="58" height="86" rx="29" fill="#FFFFFF" fillOpacity="0.78" />
          <circle cx="160" cy="52" r="9" fill="#DE7E78" />
        </svg>
      );
  }
}

/**
 * Dual-Mode Task Key-Art Layer (`A 向量主視覺` vs `B 霧光＋立繪`).
 * Completely replaces zoomed-out grey isometric floorplan CGs.
 */
export function TaskKeyArtLayer({
  questId,
  index,
  mode,
  className = '',
}: {
  questId: string;
  index: number;
  mode: TaskArtMode;
  className?: string;
}): ReactElement {
  if (mode === 'svg_keyart_a') {
    return (
      <div className={`relative w-full h-full overflow-hidden ${className}`}>
        {renderFlatKeyArtSvg(questId)}
      </div>
    );
  }

  const roomBgUrl = getQuestPhotoPlaceholderUrl(questId);
  const protag = getProtagonistPlaceholderUrls();
  const isProtagFocus =
    questId === 'quest_settle_bedroom' || questId === 'quest_full_debt_redemption';
  const charUrl = isProtagFocus
    ? protag.tachiUrl
    : DEBUG_PLACEHOLDER_SLOTS[index % DEBUG_PLACEHOLDER_SLOTS.length].tachiUrl;

  return (
    <div className={`relative w-full h-full overflow-hidden bg-slate-200 ${className}`}>
      {/* Layer 1: Zoomed interior crop hiding outer grey isometric void */}
      <img
        src={roomBgUrl}
        alt=""
        className="w-full h-full object-cover object-center scale-[2.25]"
        style={{ filter: 'blur(2.5px) saturate(1.16) brightness(1.06)' }}
      />

      {/* Layer 2: Sunlit atmospheric mist & clean steam waves */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(255,255,255,0.42) 0%, rgba(244,248,250,0.22) 55%, rgba(69,104,114,0.16) 100%)',
        }}
      />
      <svg
        viewBox="0 0 320 120"
        fill="none"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-55"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <path
          d="M0 92c54-18 112-14 168 4s106 14 152-6v30H0V92Z"
          fill="#FFFFFF"
          fillOpacity="0.65"
        />
        <circle cx="54" cy="34" r="18" fill="#FFFFFF" fillOpacity="0.28" />
        <circle cx="112" cy="54" r="10" fill="#FFFFFF" fillOpacity="0.22" />
      </svg>

      {/* Layer 3: Sharp Foreground Character Stand-In */}
      <img
        src={charUrl}
        alt=""
        className="absolute right-2 -top-1 h-[126%] w-auto object-contain object-top pointer-events-none drop-shadow-sm"
      />
    </div>
  );
}
