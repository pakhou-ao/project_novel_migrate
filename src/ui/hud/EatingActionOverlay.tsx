import { useEffect, useId, type ReactElement } from 'react';
import { getItemPlaceholderUrl } from '../assets/assetResolver.ts';

export type ActionStickerKind =
  | 'meal'
  | 'drink'
  | 'bath'
  | 'sleep'
  | 'practice'
  | 'vinyl'
  | 'shrine'
  | 'save'
  | 'wait';

export interface EatingVisualEvent {
  id: number;
  kind: ActionStickerKind;
  itemId?: string;
  title: string;
  badgeText?: string;
  satietyGain?: number;
  energyGain?: number;
  anchorPct?: { xPct: number; yPct: number };
}

function getStickerTagColor(kind: ActionStickerKind): string {
  switch (kind) {
    case 'bath':
    case 'drink':
      return '#459B7E';
    case 'sleep':
      return '#5886AA';
    case 'meal':
    case 'shrine':
      return '#C7823B';
    case 'practice':
      return '#4B9CAF';
    case 'vinyl':
      return '#846BA6';
    case 'save':
      return '#D26B7A';
    default:
      return '#547380';
  }
}

function BathDuckStickerSvg({ filterUrl }: { filterUrl: string }): ReactElement {
  return (
    <svg width="78" height="78" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
      <path d="M12 31h40l-4 20a6 6 0 0 1-5.9 4.8H21.9A6 6 0 0 1 16 51l-4-20Z" fill="#DFAA68" />
      <rect x="10" y="27" width="44" height="6.5" rx="3.2" fill="#F4C98B" />
      <rect x="13" y="38" width="38" height="3.5" rx="1.7" fill="#B98143" />
      <circle cx="38" cy="21" r="8.5" fill="#FFE07D" />
      <circle cx="29" cy="24" r="6" fill="#FFE07D" />
      <path d="M45 20.5l5 1.8-5 2v-3.8Z" fill="#EE8F5B" />
      <circle cx="40.5" cy="19.5" r="1.4" fill="#3D4E58" />
      <circle cx="22" cy="17" r="4" fill="#A6E3EE" />
    </svg>
  );
}

function PillowMoonStickerSvg({ filterUrl }: { filterUrl: string }): ReactElement {
  return (
    <svg width="78" height="78" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
      <path
        d="M13 24c0-5 5-9 19-9s19 4 19 9c2 4 2 14 0 18-1 5-6 8-19 8s-18-3-19-8c-2-4-2-14 0-18Z"
        fill="#AED8EC"
      />
      <path
        d="M17 26c0-3.5 4-6.5 15-6.5s15 3 15 6.5c1.5 3 1.5 10 0 13-1 3.5-5 5.5-15 5.5s-14-2-15-5.5c-1.5-3-1.5-10 0-13Z"
        fill="#EAF7FC"
      />
      <path d="M44 12a6.5 6.5 0 1 0 7.5 8.5 5.2 5.2 0 0 1-7.5-8.5Z" fill="#FFE285" />
      <circle cx="22" cy="14" r="2.2" fill="#FFE285" />
    </svg>
  );
}

function WaxJournalStickerSvg({ filterUrl }: { filterUrl: string }): ReactElement {
  return (
    <svg width="74" height="74" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
      <rect x="13" y="10" width="38" height="44" rx="8" fill="#F8D298" />
      <rect x="18" y="10" width="5" height="44" fill="#E3AE68" />
      <rect x="26" y="18" width="18" height="10" rx="3" fill="#FFFDF9" />
      <circle cx="43" cy="43" r="8" fill="#EE8E97" />
      <path
        d="m39.5 43.2 2.4 2.4 4.8-4.8"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Floating Die-Cut Vinyl Sticker Action Feedback Overlay (`Item #7` + Universal Action UX):
 * - Zero solid rectangular boxes; renders crisp thick-white-rimmed die-cut stickers + animated particles
 *   directly at the clicked furniture's screen anchor (`anchorPct`) or centered when triggered from phone UI.
 */
export function EatingActionOverlay({
  event,
  onDone,
}: {
  event: EatingVisualEvent | null;
  onDone: () => void;
}): ReactElement | null {
  const uid = useId().replace(/:/g, '');
  const filterId = `nagi_fx_diecut_${uid}`;
  const filterUrl = `url(#${filterId})`;

  useEffect(() => {
    if (!event) return;
    const tid = window.setTimeout(onDone, 1850);
    return () => window.clearTimeout(tid);
  }, [event, onDone]);

  if (!event) return null;

  const anchorX = event.anchorPct?.xPct ?? 50;
  const anchorY = event.anchorPct?.yPct ?? 46;
  const tagText = event.badgeText ?? event.title;
  const tagColor = getStickerTagColor(event.kind);

  return (
    <>
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id={filterId} x="-32%" y="-32%" width="164%" height="164%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="3.2" result="dilated" />
            <feFlood floodColor="#FFFFFF" floodOpacity="1" result="whiteFill" />
            <feComposite in="whiteFill" in2="dilated" operator="in" result="whiteBorder" />
            <feDropShadow
              dx="0"
              dy="4"
              stdDeviation="3.2"
              floodColor="#2B3A42"
              floodOpacity="0.22"
              result="shadowedBorder"
            />
            <feMerge>
              <feMergeNode in="shadowedBorder" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>

      <div
        key={event.id}
        style={{ left: `${anchorX.toFixed(1)}%`, top: `${anchorY.toFixed(1)}%` }}
        className="nagi-sticker-fx-stage absolute z-50 flex flex-col items-center pointer-events-none select-none"
      >
        <div className="relative w-28 h-24 flex items-center justify-center">
          {event.kind === 'meal' && (
            <>
              <svg
                width="64"
                height="28"
                viewBox="0 0 64 28"
                fill="none"
                aria-hidden="true"
                className="absolute -top-2 left-1/2 -translate-x-1/2"
              >
                <path
                  d="M16 24c-3-5 3-10 0-16"
                  stroke="#FFFFFF"
                  strokeWidth="3"
                  strokeLinecap="round"
                  className="nagi-steam-rise"
                />
                <path
                  d="M32 25c3-5-3-11 0-18"
                  stroke="#FFFFFF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  className="nagi-steam-rise"
                  style={{ animationDelay: '0.32s' }}
                />
                <path
                  d="M48 24c-3-5 3-10 0-16"
                  stroke="#FFFFFF"
                  strokeWidth="3"
                  strokeLinecap="round"
                  className="nagi-steam-rise"
                  style={{ animationDelay: '0.64s' }}
                />
              </svg>
              <img
                src={getItemPlaceholderUrl(event.itemId ?? 'food_bento_box')}
                alt={event.title}
                style={{ filter: filterUrl }}
                className="nagi-bite-bob w-20 h-20 object-contain"
              />
              <svg width="18" height="18" viewBox="0 0 24 24" style={{ filter: filterUrl }} className="absolute right-0 top-3" aria-hidden="true">
                <path d="m12 2 2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Z" fill="#FFE07D" />
              </svg>
            </>
          )}

          {event.kind === 'drink' && (
            <>
              <span
                aria-hidden="true"
                className="nagi-aroma-ripple absolute w-16 h-16 rounded-full border-[3px]"
                style={{ borderColor: 'rgba(255, 255, 255, 0.90)' }}
              />
              <span
                aria-hidden="true"
                className="nagi-aroma-ripple absolute w-16 h-16 rounded-full border-[3px]"
                style={{ borderColor: 'rgba(132, 217, 188, 0.88)', animationDelay: '0.55s' }}
              />
              <img
                src={getItemPlaceholderUrl(event.itemId ?? 'food_herbal_tea')}
                alt={event.title}
                style={{ filter: filterUrl }}
                className="nagi-sip-tilt w-[74px] h-[74px] object-contain"
              />
            </>
          )}

          {event.kind === 'bath' && (
            <>
              <span
                aria-hidden="true"
                className="nagi-soap-bubble absolute left-3 top-6 w-4 h-4 rounded-full bg-white/90 border border-white"
                style={{ ['--nagi-dx' as string]: '-8px' }}
              />
              <span
                aria-hidden="true"
                className="nagi-soap-bubble absolute right-3 top-7 w-5 h-5 rounded-full bg-[#C8F5F6]/90 border-2 border-white"
                style={{ ['--nagi-dx' as string]: '10px', animationDelay: '0.35s' }}
              />
              <span
                aria-hidden="true"
                className="nagi-soap-bubble absolute left-7 top-2 w-3 h-3 rounded-full bg-[#FFE9C2]/90 border border-white"
                style={{ ['--nagi-dx' as string]: '-4px', animationDelay: '0.7s' }}
              />
              <span
                aria-hidden="true"
                className="nagi-soap-bubble absolute right-7 top-2 w-3.5 h-3.5 rounded-full bg-white/90"
                style={{ ['--nagi-dx' as string]: '6px', animationDelay: '0.95s' }}
              />
              <BathDuckStickerSvg filterUrl={filterUrl} />
            </>
          )}

          {event.kind === 'sleep' && (
            <>
              <span
                aria-hidden="true"
                style={{ filter: filterUrl }}
                className="nagi-zzz-drift absolute right-4 top-2 text-[16px] font-black text-[#6CA6CC]"
              >
                Z
              </span>
              <span
                aria-hidden="true"
                style={{ filter: filterUrl, animationDelay: '0.42s' }}
                className="nagi-zzz-drift absolute right-1 top-6 text-[13px] font-black text-[#84B8D8]"
              >
                z
              </span>
              <span
                aria-hidden="true"
                style={{ filter: filterUrl, animationDelay: '0.84s' }}
                className="nagi-zzz-drift absolute right-6 top-8 text-[11px] font-black text-[#A2CBE4]"
              >
                z
              </span>
              <PillowMoonStickerSvg filterUrl={filterUrl} />
            </>
          )}

          {event.kind === 'practice' && (
            <>
              <span
                aria-hidden="true"
                className="nagi-aroma-ripple absolute w-16 h-16 rounded-full border-[3px]"
                style={{ borderColor: 'rgba(118, 201, 218, 0.88)' }}
              />
              <img
                src={getItemPlaceholderUrl(event.itemId ?? 'prep_bergamot_oil')}
                alt={event.title}
                style={{ filter: filterUrl }}
                className="nagi-bite-bob w-20 h-20 object-contain"
              />
              <svg width="19" height="19" viewBox="0 0 24 24" style={{ filter: filterUrl }} className="absolute left-0 top-3" aria-hidden="true">
                <path d="m12 2 2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Z" fill="#84D9BC" />
              </svg>
            </>
          )}

          {event.kind === 'vinyl' && (
            <>
              <span
                aria-hidden="true"
                style={{ filter: filterUrl, ['--nagi-dx' as string]: '-8px' }}
                className="nagi-note-bounce absolute left-2 top-3 text-[16px] font-black text-[#9179B2]"
              >
                ♪
              </span>
              <span
                aria-hidden="true"
                style={{ filter: filterUrl, ['--nagi-dx' as string]: '9px', animationDelay: '0.45s' }}
                className="nagi-note-bounce absolute right-2 top-2 text-[17px] font-black text-[#E6A263]"
              >
                ♫
              </span>
              <img
                src={getItemPlaceholderUrl(event.itemId ?? 'gift_vintage_vinyl')}
                alt={event.title}
                style={{ filter: filterUrl }}
                className="nagi-vinyl-spin w-20 h-20 object-contain"
              />
            </>
          )}

          {event.kind === 'shrine' && (
            <>
              <span
                aria-hidden="true"
                className="nagi-aroma-ripple absolute w-16 h-16 rounded-full border-[3px]"
                style={{ borderColor: 'rgba(245, 199, 135, 0.88)' }}
              />
              <img
                src={getItemPlaceholderUrl(event.itemId ?? 'food_omamori_charm')}
                alt={event.title}
                style={{ filter: filterUrl }}
                className="nagi-bite-bob w-20 h-20 object-contain"
              />
            </>
          )}

          {event.kind === 'save' && (
            <>
              <span
                aria-hidden="true"
                className="nagi-aroma-ripple absolute w-16 h-16 rounded-full border-[3px]"
                style={{ borderColor: 'rgba(247, 158, 150, 0.88)' }}
              />
              <div className="nagi-bite-bob">
                <WaxJournalStickerSvg filterUrl={filterUrl} />
              </div>
            </>
          )}

          {event.kind === 'wait' && (
            <>
              <span
                aria-hidden="true"
                className="nagi-aroma-ripple absolute w-14 h-14 rounded-full border-[2.5px]"
                style={{ borderColor: 'rgba(255, 255, 255, 0.85)' }}
              />
              <img
                src={getItemPlaceholderUrl(event.itemId ?? 'food_herbal_tea')}
                alt={event.title}
                style={{ filter: filterUrl }}
                className="nagi-sip-tilt w-[70px] h-[70px] object-contain"
              />
            </>
          )}
        </div>

        {/* Die-Cut White-Rimmed Floating Reward Pill */}
        <span
          className="px-3 py-1 rounded-full text-[11.5px] font-extrabold tracking-tight border-2 border-white whitespace-nowrap -mt-1"
          style={{
            backgroundColor: '#FFFDFB',
            color: tagColor,
            boxShadow: '0 6px 14px rgba(43, 58, 66, 0.18)',
          }}
        >
          {tagText}
        </span>
      </div>
    </>
  );
}
