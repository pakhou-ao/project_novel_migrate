import type { ReactElement } from 'react';
import type { SkyIcon, WeatherKind } from '../../core/types.ts';

interface IconProps {
  size?: number;
  className?: string;
}

export function ChevronLeftIcon({ size = 20, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M14.5 5.5 8 12l6.5 6.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CheckIcon({ size = 16, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M4.5 10.5 8.2 14.2 15.5 6.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClockSlotIcon({ size = 16, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M12 7.5v5l3.2 2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChatBubbleMiniIcon({ size = 15, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 7.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H11l-4 3v-3H7.5a3 3 0 0 1-3-3v-6Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BellMiniIcon({ size = 15, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.5 15.5h11l-1.3-2.4V10a4.2 4.2 0 1 0-8.4 0v3.1l-1.3 2.4Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M10.2 18a2 2 0 0 0 3.6 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyTraySvg({ size = 44, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="8" y="10" width="32" height="28" rx="7" stroke="currentColor" strokeWidth="2.2" opacity="0.38" />
      <path d="M8 20h32" stroke="currentColor" strokeWidth="2.2" opacity="0.32" />
      <path d="M17 6v6M31 6v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.38" />
      <circle cx="24" cy="29" r="3.2" fill="currentColor" opacity="0.22" />
    </svg>
  );
}

export function NeedGlyphSvg({
  id,
  iconSet = 'set_a',
  size = 11,
}: {
  id: 'energy' | 'satiety' | 'hygiene' | 'tension';
  iconSet?: 'set_a' | 'set_b';
  size?: number;
}): ReactElement {
  if (iconSet === 'set_b') {
    switch (id) {
      case 'energy':
        return (
          <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M16.5 14.2a6.5 6.5 0 0 1-8.2-8.2 6.8 6.8 0 1 0 8.2 8.2Z" />
          </svg>
        );
      case 'satiety':
        return (
          <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4.5c2.2 0 7.2 8.5 7.2 12.2a2.3 2.3 0 0 1-2.3 2.3H7.1a2.3 2.3 0 0 1-2.3-2.3C4.8 13 9.8 4.5 12 4.5Z" fill="currentColor" opacity="0.88" />
            <rect x="9.8" y="14.2" width="4.4" height="3.2" rx="0.8" fill="#FFFFFF" opacity="0.88" />
          </svg>
        );
      case 'hygiene':
        return (
          <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 3.5 13.8 9.2 19.5 11 13.8 12.8 12 18.5 10.2 12.8 4.5 11 10.2 9.2 12 3.5Z" />
          </svg>
        );
      case 'tension':
        return (
          <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 19.8s-6.8-4.4-8.2-8.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.2 4.4c-1.4 4-8.2 8.4-8.2 8.4Z" />
          </svg>
        );
    }
  }

  switch (id) {
    case 'energy':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M13.6 2.8 5.8 13.2h5.2l-1.2 8 8.4-10.6h-5.3l.7-7.8Z" />
        </svg>
      );
    case 'satiety':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M4.5 11.5h15a7.5 7.5 0 0 1-15 0Z" />
          <path d="M9 19.2h6" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'hygiene':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 3.5C9.2 7.4 6.2 11 6.2 14.4a5.8 5.8 0 0 0 11.6 0C17.8 11 14.8 7.4 12 3.5Z" />
        </svg>
      );
    case 'tension':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M13.1 3.2c.2 3.1-1.9 4.7-2.6 6.7-.4 1.1-.1 2.2.7 2.9 0-1.4.8-2.6 2-3.4 2.3 1.7 3.8 4 3.8 6.4a5.2 5.2 0 1 1-10.4 0c0-3.4 2.4-6.7 6.5-12.6Z" />
        </svg>
      );
  }
}

export function SkyPhaseSvg({ kind, size = 18, className = '' }: { kind: SkyIcon } & IconProps): ReactElement {
  if (kind === 'sun' || kind === 'dawn') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" fill={kind === 'dawn' ? '#E5B26B' : '#E7C167'} stroke="#B58345" strokeWidth="1.5" />
        <path
          d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"
          stroke="#B58345"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === 'sunset') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M5 17h14M8 20h8" stroke="#C5744B" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M7.5 14a4.5 4.5 0 0 1 9 0" fill="#DFA079" stroke="#C5744B" strokeWidth="1.6" />
        <path d="M12 4.5v2.5M6.2 7.2l1.6 1.6M17.8 7.2l-1.6 1.6" stroke="#C5744B" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M19 14.5A7.2 7.2 0 0 1 9.5 5a7.2 7.2 0 1 0 9.5 9.5Z"
        fill="#CBD5DC"
        stroke="#526873"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="17" cy="6.5" r="1.1" fill="#C9A86A" />
    </svg>
  );
}

export function WeatherSvg({ kind, size = 18, className = '' }: { kind: WeatherKind } & IconProps): ReactElement {
  if (kind === 'clear') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="5" fill="#E8CA74" stroke="#B58345" strokeWidth="1.6" />
      </svg>
    );
  }
  if (kind === 'cloudy') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M7 18h10.2a3.8 3.8 0 0 0 .4-7.58A5.2 5.2 0 0 0 7.4 9.6 4.2 4.2 0 0 0 7 18Z"
          fill="#E5EAED"
          stroke="#687B83"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === 'rain') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6.8 14.5h10.5a3.4 3.4 0 0 0 .4-6.77A4.8 4.8 0 0 0 8.2 7 3.8 3.8 0 0 0 6.8 14.5Z"
          fill="#E2ECEE"
          stroke="#557A86"
          strokeWidth="1.6"
        />
        <path d="M9 17.2l-1 2.8M13 17.2l-1 2.8M16.8 17.2l-1 2.8" stroke="#557A86" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" stroke="#6F8C96" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function CalendarIcon({ size = 16, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="16" rx="3.2" fill="rgba(255,255,255,0.85)" stroke="var(--nagi-accent)" strokeWidth="1.8" />
      <path d="M3.5 9.5h17" stroke="var(--nagi-accent)" strokeWidth="1.8" />
      <path d="M8 2.8v3M16 2.8v3" stroke="var(--nagi-accent)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function PhoneHandsetIcon({ size = 22, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.8" fill="rgba(255,255,255,0.8)" stroke="var(--nagi-ink)" strokeWidth="1.8" />
      <path d="M10.5 5.2h3" stroke="var(--nagi-ink-secondary)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="18.2" r="1" fill="var(--nagi-accent)" />
    </svg>
  );
}

export type PhoneAppIconKind =
  | 'messages'
  | 'calendar'
  | 'salon'
  | 'inventory'
  | 'contacts'
  | 'tasks'
  | 'map'
  | 'health'
  | 'saves'
  | 'settings'
  | 'sims';

export function PhoneAppTileSvg({ kind, size = 26 }: { kind: PhoneAppIconKind; size?: number }): ReactElement {
  switch (kind) {
    case 'messages':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 6.5a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5l-4.5 3.5V16.5H7a3 3 0 0 1-3-3v-7Z"
            fill="var(--nagi-accent-soft)"
            stroke="var(--nagi-accent)"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M8.5 9.5h7M8.5 12.5h4.5" stroke="var(--nagi-accent)" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'calendar':
      return <CalendarIcon size={size} />;
    case 'salon':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-8.5Z"
            fill="rgba(184, 144, 102, 0.16)"
            stroke="#9E7952"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M9.5 20.5v-6h5v6" stroke="#9E7952" strokeWidth="1.7" />
        </svg>
      );
    case 'inventory':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M5 8.5h14l-1.1 11a1.5 1.5 0 0 1-1.5 1.4H7.6a1.5 1.5 0 0 1-1.5-1.4L5 8.5Z"
            fill="rgba(85, 121, 109, 0.15)"
            stroke="#4F776A"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M9 8.5V6.8a3 3 0 0 1 6 0v1.7" stroke="#4F776A" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'contacts':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8.5" r="3.4" fill="rgba(108, 102, 134, 0.16)" stroke="#635D7C" strokeWidth="1.7" />
          <path d="M5.5 19.5c.8-3.3 3.4-5 6.5-5s5.7 1.7 6.5 5" stroke="#635D7C" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'tasks':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="4.5" y="4" width="15" height="16" rx="2.8" fill="rgba(194, 94, 104, 0.14)" stroke="#AE5560" strokeWidth="1.7" />
          <path d="m8.2 10 1.8 1.8 3.6-3.6M8.2 15.2h7.2" stroke="#AE5560" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'map':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M3.5 6.2 9 4l6 2.2 5.5-2.2v13.8L15 20l-6-2.2-5.5 2.2V6.2Z"
            fill="rgba(76, 168, 200, 0.16)"
            stroke="#368AA6"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M9 4v13.8M15 6.2V20" stroke="#368AA6" strokeWidth="1.4" />
        </svg>
      );
    case 'health':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 20s-7-4.5-8.2-9A4.8 4.8 0 0 1 12 6.8 4.8 4.8 0 0 1 20.2 11C19 15.5 12 20 12 20Z"
            fill="rgba(220, 94, 108, 0.16)"
            stroke="#C95664"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M7.5 12h2.2l1.3-2.5 2 5 1.3-2.5h2.2" stroke="#C95664" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'saves':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M5.5 4.5h10l3 3v12a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19.5V6a1.5 1.5 0 0 1 1.5-1.5Z"
            fill="rgba(90, 174, 192, 0.16)"
            stroke="#459EB6"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M8.5 4.5v5h6v-5M8 19.5v-5.5h8v5.5" stroke="#459EB6" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'settings':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 7.5h14M5 12h14M5 16.5h14" stroke="#6A82CC" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="9" cy="7.5" r="2.2" fill="#FFFFFF" stroke="#6A82CC" strokeWidth="1.7" />
          <circle cx="15" cy="12" r="2.2" fill="#FFFFFF" stroke="#6A82CC" strokeWidth="1.7" />
          <circle cx="10.5" cy="16.5" r="2.2" fill="#FFFFFF" stroke="#6A82CC" strokeWidth="1.7" />
        </svg>
      );
    case 'sims':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="7" r="3" fill="var(--nagi-accent-soft)" stroke="var(--nagi-accent)" strokeWidth="1.7" />
          <path d="M7.5 19.5c0-3.2 2-5.5 4.5-5.5s4.5 2.3 4.5 5.5" stroke="var(--nagi-accent)" strokeWidth="1.7" strokeLinecap="round" />
          <path d="m18.5 5 0.7 1.8L21 7.5l-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" fill="#F59E0B" />
        </svg>
      );
  }
}

export function TransitSvg({ kind, size = 16 }: { kind: 'walk' | 'train' | 'taxi'; size?: number }): ReactElement {
  if (kind === 'train') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="5.5" y="3.5" width="13" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
        <path d="M6 11.5h12M9 17.5l-2 3M15 17.5l2 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="9" cy="14.5" r="1" fill="currentColor" />
        <circle cx="15" cy="14.5" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'taxi') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4.5 13.5 6.8 8h10.4l2.3 5.5v4.8h-2v-1.5h-11v1.5h-2v-4.8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M9.5 5.5h5v2.5h-5z" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="8" cy="13.8" r="1" fill="currentColor" />
        <circle cx="16" cy="13.8" r="1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12.5" cy="5.5" r="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="m10 10 2.5-1 2 3.5 2.5 1.5M12 10.5l-2.5 5.5-2 3M13.5 14.5l2.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function InfoCircleIcon({ size = 15, className = '' }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 9.2v4.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="10" cy="6.2" r="1" fill="currentColor" />
    </svg>
  );
}

export function CloseIcon({ size = 18 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M5.5 5.5 14.5 14.5M14.5 5.5 5.5 14.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function DiceD8Icon({ size = 20 }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polygon points="12,2.5 21,12 12,21.5 3,12" fill="var(--nagi-accent-soft)" stroke="var(--nagi-accent)" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 2.5 8 12l4 9.5M12 2.5 16 12l-4 9.5M3 12h18" stroke="var(--nagi-accent)" strokeWidth="1.2" opacity="0.6" />
    </svg>
  );
}
