"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { pinColor, storageZoneEmoji, type StorageMode, type StoragePin, type StorageZone } from "@/lib/storage";
import { matchRecipeStoragePins } from "@/lib/storage-match";
import type { MenuItem } from "@/lib/types";

const LS_STORAGE = "geto:storage:v1";

interface StorageResponse {
  ok?: boolean;
  mode?: StorageMode;
  zones?: StorageZone[];
  pins?: StoragePin[];
}

function storageHref(zoneId: string, pinId: string): string {
  return `/storage?zone=${encodeURIComponent(zoneId)}&pin=${encodeURIComponent(pinId)}`;
}

/**
 * 레시피 상세(/recipe/[id])에 붙는 "이 메뉴 재료 위치" 섹션.
 * /api/storage 의 구역·핀 데이터를 받아 메뉴와 연관된 핀만 골라 보여주고,
 * 칩을 누르면 그 구역 사진 위에서 핀을 반짝이게 강조해 인라인으로 펼친다.
 */
export function RecipeStoragePins({ menu }: { menu: MenuItem }) {
  const [zones, setZones] = useState<StorageZone[]>([]);
  const [pins, setPins] = useState<StoragePin[]>([]);
  const [activePinId, setActivePinId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/storage", { cache: "no-store", credentials: "same-origin" })
      .then((r) => r.json())
      .then((j: StorageResponse) => {
        if (!alive || !j?.ok) return;
        let zs = Array.isArray(j.zones) ? j.zones : [];
        let ps = Array.isArray(j.pins) ? j.pins : [];
        if (j.mode !== "supabase") {
          // 로컬 저장 모드에서는 /storage 화면이 쓰는 localStorage 값을 우선 사용
          try {
            const raw = localStorage.getItem(LS_STORAGE);
            if (raw) {
              const parsed = JSON.parse(raw) as { zones?: StorageZone[]; pins?: StoragePin[] };
              if (Array.isArray(parsed.zones) && parsed.zones.length && Array.isArray(parsed.pins)) {
                zs = parsed.zones;
                ps = parsed.pins;
              }
            }
          } catch {
            /* ignore corrupted local storage */
          }
        }
        setZones(zs);
        setPins(ps);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const matches = useMemo(() => matchRecipeStoragePins(menu, zones, pins), [menu, zones, pins]);

  if (matches.length === 0) return null;

  const active = matches.find((m) => m.pin.id === activePinId) ?? null;
  const first = matches[0];
  const jumpTarget = active ?? first;
  const activeColor = active ? pinColor(active.pin.color) : null;
  const zonePins = active ? pins.filter((p) => p.zoneId === active.zone.id) : [];
  const activeNo = active ? zonePins.findIndex((p) => p.id === active.pin.id) + 1 : 0;

  return (
    <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-ink-900">
            📍 이 메뉴 재료 위치 <span className="text-sm font-bold text-brand-600">({matches.length}개)</span>
          </h2>
          <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-ink-500">
            재료 칩을 누르면 해당 구역 사진에서 반짝이는 핀 위치를 바로 보여드려요.
          </p>
        </div>
        <Link
          href={storageHref(jumpTarget.zone.id, jumpTarget.pin.id)}
          className="shrink-0 rounded-full bg-brand-50 px-3 py-1.5 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200 transition active:scale-95"
        >
          📍 재료 지도에서 보기 →
        </Link>
      </div>

      {/* 매칭된 재료 칩: 구역명 · 재료명 */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {matches.map((m) => {
          const isActive = activePinId === m.pin.id;
          const c = pinColor(m.pin.color);
          return (
            <button
              key={m.pin.id}
              type="button"
              onClick={() => setActivePinId(isActive ? null : m.pin.id)}
              aria-expanded={isActive}
              className={`flex max-w-full items-center gap-1 rounded-full px-3 py-1.5 text-left text-xs font-bold ring-1 ring-inset transition active:scale-95 ${
                isActive ? "bg-ink-900 text-white ring-ink-900" : c.soft
              }`}
            >
              {isActive ? (
                <span className="shrink-0 text-amber-300" aria-hidden>
                  📍
                </span>
              ) : (
                <span className={`h-2 w-2 shrink-0 rounded-full ${c.dot}`} aria-hidden />
              )}
              <span className="truncate">
                {m.zone.name} · {m.pin.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* 칩을 누르면 펼쳐지는 구역 사진 + 강조 핀 */}
      {active && activeColor && (
        <div key={active.pin.id} className="animate-pop mt-3 overflow-hidden rounded-2xl bg-ink-50/70 ring-1 ring-ink-100">
          <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
            <p className="min-w-0 truncate text-xs font-extrabold text-ink-800">
              {storageZoneEmoji(active.zone)} {active.zone.name}
            </p>
            <button
              type="button"
              onClick={() => setActivePinId(null)}
              className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-ink-500 ring-1 ring-ink-200 active:scale-95"
            >
              접기 ▲
            </button>
          </div>

          <div className="p-3">
            <div className="relative overflow-hidden rounded-2xl bg-ink-900 shadow-card ring-1 ring-ink-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={active.zone.imageUrl}
                alt={`${active.zone.name} 사진`}
                className="block h-auto w-full select-none"
                draggable={false}
              />
              {zonePins.map((pin, i) => {
                const c = pinColor(pin.color);
                const isTarget = pin.id === active.pin.id;
                return (
                  <span
                    key={pin.id}
                    className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${
                      isTarget ? "z-20 scale-110" : "z-10 opacity-60"
                    }`}
                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                  >
                    <span
                      className={`relative flex items-center justify-center rounded-full font-extrabold text-white shadow-lg ring-2 ring-white ${c.bg} ${
                        isTarget ? "h-8 w-8 text-xs ring-4 ring-amber-300" : "h-4 w-4 text-[8px]"
                      }`}
                    >
                      {isTarget ? i + 1 : ""}
                      {isTarget && (
                        <span className={`absolute inset-0 -z-10 animate-ping rounded-full ${c.bg} opacity-60`} aria-hidden />
                      )}
                    </span>
                    {isTarget && (
                      <span className="mt-1 max-w-[190px] truncate rounded bg-ink-900/90 px-2 py-0.5 text-[11px] font-extrabold leading-tight text-white shadow-sm ring-1 ring-amber-300 backdrop-blur-sm">
                        {pin.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>

            <div className="mt-2.5 rounded-2xl bg-white p-3 shadow-card ring-1 ring-ink-100/60">
              <div className="flex items-start gap-2.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white shadow ${activeColor.bg}`}
                >
                  {activeNo > 0 ? activeNo : 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold text-ink-400">{active.zone.name} · {activeNo > 0 ? activeNo : 1}번 핀</p>
                  <p className="break-words text-base font-extrabold leading-snug text-ink-900">{active.pin.label}</p>
                  {active.pin.memo ? (
                    <p className="mt-1.5 whitespace-pre-line rounded-xl bg-ink-50 px-2.5 py-2 text-xs font-semibold leading-relaxed text-ink-700">
                      {active.pin.memo}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] font-semibold text-ink-400">메모가 아직 없어요.</p>
                  )}
                </div>
              </div>
              <Link
                href={storageHref(active.zone.id, active.pin.id)}
                className="mt-2.5 flex items-center justify-center rounded-xl bg-ink-900 px-3 py-2.5 text-xs font-bold text-white transition active:scale-[0.98]"
              >
                📍 재료 지도에서 보기 →
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
