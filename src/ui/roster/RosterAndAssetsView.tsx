import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { VenuesRegistry } from '../../core/types.ts';
import {
  listBakedFurnitureCatalog,
  listBakedRoomGallery,
  type RoomPaletteThemeId,
} from '../scene/bakedVenueManifest.ts';
import { GlassPanel, UnderlineTabs } from '../primitives/GlassPrimitives.tsx';
import { ChevronLeftIcon } from '../primitives/VectorIcons.tsx';
import { FurnitureInspectorModal } from './FurnitureInspectorModal.tsx';
import { RoomInspectorModal } from './RoomInspectorModal.tsx';
import {
  resolveFurnitureLabelZh,
  ROOM_THEME_META,
} from './furnitureLabelsZh.ts';

type RosterSectionId = 'furniture' | 'rooms' | 'chars' | 'placeholders';

interface RosterCard {
  id: string;
  category: 'protagonist' | 'romanceable' | 'supporting';
  displayName: string;
  fullName: string;
  portraitUrl: string | null;
  everydayDisplayReady: boolean;
}

interface RosterBaselineFeed {
  summary: {
    totalNamed: number;
    protagonistCount: number;
    romanceableCount: number;
    supportingCount: number;
    everydayReadyCount: number;
  };
  cards: RosterCard[];
}

interface PlaceholderManifestDoc {
  quarantineDir: string;
  totalFiles: number;
  totalMB: number;
  items: Array<{
    id: string;
    category: string;
    placeholderUrl: string;
    replaceTargetHint: string;
  }>;
}

function getInitialRosterTab(): RosterSectionId {
  if (typeof window === 'undefined') return 'furniture';
  const raw = new URLSearchParams(window.location.search).get('tab');
  if (raw === 'rooms' || raw === 'chars' || raw === 'placeholders' || raw === 'furniture') {
    return raw;
  }
  return 'furniture';
}

/**
 * Unified `?view=roster` Asset & Gallery Inspector (`G34`).
 * Keeps gallery cards picture-dominant (`>= 78%` image area) and preserves `revealLevel: 0` spoiler safety.
 */
export function RosterAndAssetsView({
  venuesReg,
  onBackToWorkbench,
}: {
  venuesReg: VenuesRegistry;
  onBackToWorkbench: () => void;
}): ReactElement {
  const [section, setSection] = useState<RosterSectionId>(getInitialRosterTab);
  const [charTab, setCharTab] = useState<'all' | 'protagonist' | 'romanceable' | 'supporting'>('all');
  const [furnSearch, setFurnSearch] = useState<string>('');
  const [furnTheme, setFurnTheme] = useState<'all' | RoomPaletteThemeId>('all');
  const [showAllVariants, setShowAllVariants] = useState<boolean>(false);
  const [roomVenueFilter, setRoomVenueFilter] = useState<string>('all');

  const [inspectedFurnIdx, setInspectedFurnIdx] = useState<number | null>(null);
  const [inspectedRoomIdx, setInspectedRoomIdx] = useState<number | null>(null);

  const [rosterFeed, setRosterFeed] = useState<RosterBaselineFeed | null>(null);
  const [placeholderManifest, setPlaceholderManifest] = useState<PlaceholderManifestDoc | null>(null);

  const allFurniture = useMemo(() => listBakedFurnitureCatalog(), []);
  const allRooms = useMemo(() => listBakedRoomGallery(venuesReg), [venuesReg]);

  const venueFilterOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of allRooms) {
      if (!seen.has(r.venueId)) seen.set(r.venueId, r.venueName);
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [allRooms]);

  useEffect(() => {
    fetch('/generated/roster-baseline.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: RosterBaselineFeed | null) => setRosterFeed(d))
      .catch(() => setRosterFeed(null));

    fetch('/generated/temp-placeholders.manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PlaceholderManifestDoc | null) => setPlaceholderManifest(d))
      .catch(() => setPlaceholderManifest(null));
  }, []);

  const handleTabChange = (next: RosterSectionId) => {
    setSection(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'roster');
      url.searchParams.set('tab', next);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const filteredFurniture = useMemo(() => {
    const q = furnSearch.trim().toLowerCase();
    let list = allFurniture;
    if (furnTheme !== 'all') {
      list = list.filter((item) => item.theme === furnTheme);
    } else if (!showAllVariants) {
      const seenCatalog = new Set<string>();
      list = list.filter((item) => {
        if (seenCatalog.has(item.catalogId)) return false;
        seenCatalog.add(item.catalogId);
        return true;
      });
    }
    if (q) {
      list = list.filter((item) => {
        const zh = resolveFurnitureLabelZh(item.catalogId).toLowerCase();
        return (
          zh.includes(q) ||
          item.catalogId.toLowerCase().includes(q) ||
          item.codeLabel.toLowerCase().includes(q)
        );
      });
    }
    return list;
  }, [allFurniture, furnSearch, furnTheme, showAllVariants]);

  const filteredRooms = useMemo(
    () =>
      roomVenueFilter === 'all'
        ? allRooms
        : allRooms.filter((r) => r.venueId === roomVenueFilter),
    [allRooms, roomVenueFilter],
  );

  const cards = (rosterFeed?.cards ?? []).filter((c) =>
    charTab === 'all' ? true : c.category === charTab,
  );

  const uniqueModelCount = useMemo(
    () => new Set(allFurniture.map((f) => f.catalogId)).size,
    [allFurniture],
  );

  return (
    <div className="min-h-screen bg-[#EDF2F3] text-[#182232] px-4 py-5 sm:px-6">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Clean Single Top Bar */}
        <GlassPanel strong className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-label="返回"
              onClick={onBackToWorkbench}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-slate-900/6 active:scale-95 transition cursor-pointer"
              style={{ color: 'var(--nagi-ink)' }}
            >
              <ChevronLeftIcon size={18} />
            </button>
            <h1 className="text-[16px] font-bold tracking-tight m-0 text-[#182232]">
              資產圖鑑
            </h1>
            <div className="hidden sm:block w-px h-5 bg-slate-900/10 mx-1" />
            <UnderlineTabs
              tabs={[
                { id: 'furniture', label: '家具', badge: filteredFurniture.length },
                { id: 'rooms', label: '房間', badge: filteredRooms.length },
                { id: 'chars', label: '角色', badge: rosterFeed?.summary.totalNamed ?? 30 },
                { id: 'placeholders', label: '佔位', badge: placeholderManifest?.totalFiles ?? 0 },
              ]}
              active={section}
              onChange={handleTabChange}
            />
          </div>

          {/* Contextual Ultra-Compact Filters */}
          <div className="flex items-center gap-2">
            {section === 'furniture' && (
              <>
                <input
                  type="search"
                  value={furnSearch}
                  onChange={(e) => setFurnSearch(e.target.value)}
                  placeholder="搜尋家具…"
                  className="h-8 w-36 sm:w-44 px-3 rounded-full text-[12px] bg-white/85 border border-slate-900/10 text-[#182232] placeholder:text-slate-400 focus:outline-none focus:border-[#4A9379]"
                />
                <select
                  aria-label="色票主題篩選"
                  value={furnTheme}
                  onChange={(e) => setFurnTheme(e.target.value as 'all' | RoomPaletteThemeId)}
                  className="h-8 px-3 rounded-full text-[12px] font-medium bg-white/85 border border-slate-900/10 text-[#182232] cursor-pointer focus:outline-none focus:border-[#4A9379]"
                >
                  <option value="all">全部色票</option>
                  <option value="oat_hinoki">燕麥白檜</option>
                  <option value="sage_atelier">海霧鼠尾草</option>
                  <option value="onsen_stone">湯屋石木</option>
                </select>
                {furnTheme === 'all' && (() => {
                  const variantBtnLabel = showAllVariants ? `全款 (${allFurniture.length})` : `去重 (${uniqueModelCount})`;
                  return (
                    <button
                      type="button"
                      onClick={() => setShowAllVariants((v) => !v)}
                      className="h-8 px-3 rounded-full text-[12px] font-semibold border transition cursor-pointer tabular-nums"
                      style={
                        showAllVariants
                          ? {
                              backgroundColor: 'rgba(74, 147, 121, 0.14)',
                              borderColor: 'rgba(74, 147, 121, 0.36)',
                              color: '#2F6855',
                            }
                          : {
                              backgroundColor: 'rgba(255,255,255,0.85)',
                              borderColor: 'rgba(15,23,42,0.1)',
                              color: '#52627A',
                            }
                      }
                    >
                      {variantBtnLabel}
                    </button>
                  );
                })()}
              </>
            )}

            {section === 'rooms' && (
              <select
                aria-label="據點篩選"
                value={roomVenueFilter}
                onChange={(e) => setRoomVenueFilter(e.target.value)}
                className="h-8 px-3 rounded-full text-[12px] font-medium bg-white/85 border border-slate-900/10 text-[#182232] cursor-pointer focus:outline-none focus:border-[#4A9379]"
              >
                <option value="all">全部據點 ({allRooms.length})</option>
                {venueFilterOptions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}

            {section === 'chars' && (
              <select
                aria-label="角色分類"
                value={charTab}
                onChange={(e) =>
                  setCharTab(e.target.value as 'all' | 'protagonist' | 'romanceable' | 'supporting')
                }
                className="h-8 px-3 rounded-full text-[12px] font-medium bg-white/85 border border-slate-900/10 text-[#182232] cursor-pointer focus:outline-none focus:border-[#4A9379]"
              >
                <option value="all">全部 ({rosterFeed?.summary.totalNamed ?? 30})</option>
                <option value="protagonist">主角 ({rosterFeed?.summary.protagonistCount ?? 1})</option>
                <option value="romanceable">Type 1 ({rosterFeed?.summary.romanceableCount ?? 23})</option>
                <option value="supporting">Type 2 ({rosterFeed?.summary.supportingCount ?? 6})</option>
              </select>
            )}
          </div>
        </GlassPanel>

        {/* Tab 1: Pure Furniture Gallery */}
        {section === 'furniture' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
            {filteredFurniture.map((item, idx) => {
              const titleZh = resolveFurnitureLabelZh(item.catalogId);
              const themeMeta = ROOM_THEME_META[item.theme];
              return (
                <button
                  key={item.spriteKey}
                  type="button"
                  onClick={() => setInspectedFurnIdx(idx)}
                  className="group text-left rounded-2xl overflow-hidden bg-white/90 border border-slate-900/8 shadow-sm hover:shadow-md hover:border-[#4A9379]/45 active:scale-[0.985] transition cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-square w-full bg-[#F5F7F8] flex items-center justify-center p-2.5 overflow-hidden">
                    <img
                      src={item.colorUrl}
                      alt={titleZh}
                      loading="lazy"
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                    <span
                      aria-hidden="true"
                      title={themeMeta.label}
                      className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full border border-black/10"
                      style={{ backgroundColor: themeMeta.dot }}
                    />
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-900/5">
                    <span className="text-[13px] font-semibold text-[#182232] truncate">
                      {titleZh}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 shrink-0 tabular-nums">
                      {item.codeLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Tab 2: Pure Rooms Gallery */}
        {section === 'rooms' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRooms.map((room, idx) => {
              const bldgPct = (100 / Math.max(0.5, room.bundle.buildingScaleRatio)).toFixed(2);
              const themeMeta = ROOM_THEME_META[room.theme];
              return (
                <button
                  key={room.zoneId}
                  type="button"
                  onClick={() => setInspectedRoomIdx(idx)}
                  className="group text-left rounded-2xl overflow-hidden bg-white/90 border border-slate-900/8 shadow-sm hover:shadow-md hover:border-[#4A9379]/45 active:scale-[0.99] transition cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-[5/4] w-full bg-[#CBD6DC] overflow-hidden flex items-center justify-center">
                    {room.bundle.exteriorUrl && (
                      <img
                        src={room.bundle.exteriorUrl}
                        alt=""
                        loading={idx < 6 ? 'eager' : 'lazy'}
                        className="absolute inset-0 w-full h-full object-cover opacity-85"
                      />
                    )}
                    <img
                      src={room.bundle.colorUrl}
                      alt={room.zoneLabel}
                      loading={idx < 6 ? 'eager' : 'lazy'}
                      className="relative object-contain group-hover:scale-[1.03] transition-transform duration-300"
                      style={{ width: `${bldgPct}%`, height: `${bldgPct}%` }}
                    />
                    <span
                      aria-hidden="true"
                      title={themeMeta.label}
                      className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full border border-white/80 shadow-sm"
                      style={{ backgroundColor: themeMeta.dot }}
                    />
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-t border-slate-900/5">
                    <span className="text-[14px] font-bold text-[#182232] truncate">
                      {room.zoneLabel}
                    </span>
                    <span className="text-[12px] font-medium text-slate-400 shrink-0 truncate">
                      {room.venueName}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Tab 3: Characters (revealLevel: 0) */}
        {section === 'chars' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
            {cards.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl overflow-hidden bg-white/90 border border-slate-900/8 shadow-sm flex flex-col"
              >
                <div className="aspect-[3/4] bg-[#E2E8F0] flex items-center justify-center">
                  {c.portraitUrl ? (
                    <img
                      src={c.portraitUrl}
                      alt={c.displayName}
                      loading="lazy"
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span className="text-[28px] font-bold text-[#7B8BA3]">
                      {c.displayName[0]}
                    </span>
                  )}
                </div>
                <div className="p-2.5 flex items-baseline justify-between gap-1">
                  <span className="text-[13px] font-bold text-[#182232]">{c.displayName}</span>
                  <span className="text-[11px] text-[#52627A] truncate">{c.fullName}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 4: Quarantine Placeholders */}
        {section === 'placeholders' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {(placeholderManifest?.items ?? []).map((item) => (
              <div
                key={item.id}
                className="rounded-xl px-3.5 py-2.5 bg-white/90 border border-slate-900/8 flex items-center justify-between gap-3 text-[12px]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#182232] truncate">{item.id}</div>
                  <div className="text-[#52627A] truncate">{item.replaceTargetHint}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold shrink-0">
                  {item.category}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Individual Interactive Furniture Inspector */}
      {inspectedFurnIdx !== null && filteredFurniture[inspectedFurnIdx] && (
        <FurnitureInspectorModal
          items={filteredFurniture}
          activeIndex={inspectedFurnIdx}
          onSelectIndex={setInspectedFurnIdx}
          onClose={() => setInspectedFurnIdx(null)}
        />
      )}

      {/* Individual Interactive Room Inspector */}
      {inspectedRoomIdx !== null && filteredRooms[inspectedRoomIdx] && (
        <RoomInspectorModal
          rooms={filteredRooms}
          activeIndex={inspectedRoomIdx}
          onSelectIndex={setInspectedRoomIdx}
          onClose={() => setInspectedRoomIdx(null)}
        />
      )}
    </div>
  );
}
