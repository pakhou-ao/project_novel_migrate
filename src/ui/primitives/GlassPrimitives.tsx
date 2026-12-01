import { useId, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { InfoCircleIcon } from './VectorIcons.tsx';

export function GlassPanel({
  children,
  className = '',
  strong = false,
  style,
}: {
  children: ReactNode;
  className?: string;
  strong?: boolean;
  style?: CSSProperties;
}): ReactElement {
  return (
    <div
      className={`rounded-2xl ${className}`}
      style={{
        backgroundColor: strong ? 'var(--nagi-glass-strong-bg)' : 'var(--nagi-glass-bg)',
        backdropFilter: 'blur(var(--nagi-glass-blur))',
        WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
        border: '1px solid var(--nagi-glass-border)',
        boxShadow: 'var(--nagi-glass-shadow)',
        color: 'var(--nagi-ink)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function GlassCapsule({
  children,
  className = '',
  onClick,
  style,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  style?: CSSProperties;
}): ReactElement {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`rounded-full flex items-center gap-1.5 ${onClick ? 'cursor-pointer active:scale-[0.98] transition-transform' : ''} ${className}`}
      style={{
        backgroundColor: 'var(--nagi-glass-bg)',
        backdropFilter: 'blur(var(--nagi-glass-blur))',
        WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
        border: '1px solid var(--nagi-glass-border)',
        boxShadow: 'var(--nagi-glass-shadow)',
        color: 'var(--nagi-ink)',
        ...style,
      }}
    >
      {children}
    </Tag>
  );
}

export function BrightButton({
  children,
  variant = 'primary',
  disabled = false,
  onClick,
  className = '',
  title,
  dataOnboardingTarget,
}: {
  children: ReactNode;
  variant?: 'primary' | 'amber' | 'soft' | 'ghost';
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  title?: string;
  dataOnboardingTarget?: string;
}): ReactElement {
  if (variant === 'ghost') {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        title={title}
        data-onboarding-target={dataOnboardingTarget}
        className={`w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-slate-900/6 active:scale-95 transition disabled:opacity-40 cursor-pointer ${className}`}
        style={{ color: 'var(--nagi-ink)' }}
      >
        {children}
      </button>
    );
  }

  const baseStyle: CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: 'var(--nagi-accent)',
          color: '#FFFFFF',
          boxShadow: 'var(--nagi-accent-shadow)',
        }
      : variant === 'amber'
        ? {
            backgroundColor: 'var(--nagi-warm)',
            color: '#FFFFFF',
            boxShadow: '0 6px 14px rgba(154, 114, 70, 0.22)',
          }
        : {
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            color: 'var(--nagi-ink)',
            border: '1px solid var(--nagi-glass-border)',
          };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      data-onboarding-target={dataOnboardingTarget}
      style={baseStyle}
      className={`px-3.5 py-2 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-45 disabled:saturate-50 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function UnderlineTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; badge?: number | string }>;
  active: T;
  onChange: (id: T) => void;
}): ReactElement {
  return (
    <div className="flex items-center gap-4 border-b border-slate-900/10 px-1 overflow-x-auto nagi-scroll">
      {tabs.map((tab) => {
        const isOn = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className="relative py-2.5 text-[13px] whitespace-nowrap transition-colors cursor-pointer"
            style={{
              fontWeight: isOn ? 700 : 500,
              color: isOn ? 'var(--nagi-ink)' : 'var(--nagi-ink-secondary)',
            }}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== 0 && (
              <span
                className="ml-1.5 px-1.5 py-0.5 text-[12px] leading-none rounded-full font-semibold tabular-nums"
                style={{
                  backgroundColor: 'var(--nagi-accent-soft)',
                  color: 'var(--nagi-accent)',
                }}
              >
                {tab.badge}
              </span>
            )}
            {isOn && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full"
                style={{ backgroundColor: 'var(--nagi-accent)' }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function HoverInfoBadge({
  tooltip,
  align = 'left',
}: {
  tooltip: string;
  align?: 'left' | 'center' | 'right';
}): ReactElement {
  const [open, setOpen] = useState(false);
  const alignCls =
    align === 'right'
      ? 'right-0'
      : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0';

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={() => setOpen((v) => !v)}
    >
      <button
        type="button"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={tooltip}
        className="transition-colors cursor-help inline-flex items-center justify-center p-0.5 opacity-65 hover:opacity-100"
        style={{ color: 'var(--nagi-ink-secondary)' }}
      >
        <InfoCircleIcon size={15} />
      </button>
      {open && (
        <span
          role="tooltip"
          className={`absolute ${alignCls} bottom-6 z-50 w-52 rounded-xl px-3 py-2 text-[12px] leading-relaxed shadow-lg pointer-events-none`}
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.98)',
            border: '1px solid rgba(24, 34, 50, 0.14)',
            color: 'var(--nagi-ink)',
          }}
        >
          {tooltip}
        </span>
      )}
    </span>
  );
}

/**
 * Shared dynamic segmented tab switcher with sliding gradient pill (`#11`).
 */
export function SlidingSegmentedTabs<T extends string>({
  tabs,
  active,
  onChange,
  size = 'md',
  pillBackground = 'linear-gradient(135deg, #6DC7D8 0%, #4D9FB4 100%)',
  className = '',
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
  size?: 'sm' | 'md';
  pillBackground?: string;
  className?: string;
}): ReactElement {
  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === active));
  const padPx = size === 'sm' ? 2 : 4;
  const count = Math.max(1, tabs.length);

  return (
    <div
      className={`relative grid items-center border border-white/95 ${
        size === 'sm' ? 'p-[2px] rounded-xl' : 'p-1 rounded-[16px]'
      } ${className}`}
      style={{
        gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
        backgroundColor: size === 'sm' ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 253, 249, 0.85)',
        boxShadow:
          size === 'sm'
            ? 'inset 0 1px 0 rgba(255,255,255,0.8), 0 2px 6px rgba(43, 58, 66, 0.05)'
            : '0 4px 12px rgba(43, 58, 66, 0.06)',
      }}
    >
      <span
        aria-hidden="true"
        className={size === 'sm' ? 'rounded-[9px]' : 'rounded-[12px]'}
        style={{
          position: 'absolute',
          top: padPx,
          bottom: padPx,
          left: padPx,
          width: `calc((100% - ${padPx * 2}px) / ${count})`,
          transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          background: pillBackground,
          boxShadow: '0 3px 10px rgba(77, 159, 180, 0.28)',
        }}
      />
      {tabs.map((t) => {
        const isOn = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`relative z-10 cursor-pointer font-bold transition-colors duration-200 whitespace-nowrap flex items-center justify-center ${
              size === 'sm'
                ? 'h-6 px-2 text-[11px] rounded-[9px]'
                : 'h-8 px-2 text-[12px] rounded-[12px]'
            }`}
            style={{
              color: isOn ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
            }}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Enlarged head-crop circular avatar for standing character `tachi` sprites (`#2`).
 */
export function CharacterHeadAvatar({
  src,
  alt,
  size = 28,
  borderColor = '#FFFFFF',
  bgGradient = 'linear-gradient(180deg, #E2F0F4 0%, #F5FAFB 100%)',
  title,
  className = '',
}: {
  src: string;
  alt: string;
  size?: number;
  borderColor?: string;
  bgGradient?: string;
  title?: string;
  className?: string;
}): ReactElement {
  return (
    <span
      title={title}
      className={`inline-block rounded-full overflow-hidden shrink-0 shadow-xs ${className}`}
      style={{
        width: size,
        height: size,
        border: `2px solid ${borderColor}`,
        background: bgGradient,
      }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="w-full h-full object-cover pointer-events-none select-none"
        style={{
          objectPosition: '50% 8%',
          transform: 'scale(2.35)',
          transformOrigin: '50% 11%',
        }}
      />
    </span>
  );
}

/**
 * Die-cut white-rimmed Chibi Head Sticker for Map Locations (`isoUrl` tightly framed on chibi head).
 */
export function ChibiHeadSticker({
  src,
  alt,
  size = 30,
  title,
  className = '',
}: {
  src: string;
  alt: string;
  size?: number;
  title?: string;
  className?: string;
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  const filterId = `chibi_stk_${uid}`;
  const posClass = /\b(absolute|fixed|sticky)\b/.test(className) ? '' : 'relative';

  return (
    <span
      title={title}
      className={`${posClass} inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id={filterId} x="-35%" y="-35%" width="170%" height="170%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="2.2" result="dilated" />
            <feFlood floodColor="#FFFFFF" floodOpacity="1" result="whiteFill" />
            <feComposite in="whiteFill" in2="dilated" operator="in" result="whiteBorder" />
            <feDropShadow dx="0" dy="2" stdDeviation="1.8" floodColor="#2B3A42" floodOpacity="0.28" result="shadowedBorder" />
            <feMerge>
              <feMergeNode in="shadowedBorder" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>
      <span
        className="w-full h-full block"
        style={{ filter: `url(#${filterId})` }}
      >
        <span
          role="img"
          aria-label={alt}
          className="w-full h-full overflow-hidden rounded-full block bg-no-repeat pointer-events-none select-none"
          style={{
            backgroundImage: `url("${src}")`,
            backgroundSize: '220% 220%',
            backgroundPosition: '50% 10%',
          }}
        />
      </span>
    </span>
  );
}
