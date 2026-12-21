"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWiki } from "@/components/WikiProvider";
import { matchMenusForStoragePin } from "@/lib/storage-match";
import {
  clampPercent,
  nextPinColor,
  normalizeStorageText,
  pinColor,
  storageAbsoluteTime,
  storageRelativeTime,
  storageZoneEmoji,
  STORAGE_COLORS,
  type StorageMode,
  type StoragePin,
  type StorageZone,
} from "@/lib/storage";
import type { Revision } from "@/lib/types";
import { requestUnlock } from "@/lib/ui";

const LS_STORAGE = "geto:storage:v1";

function localId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

type EditorDraft = {
  kind: "create" | "edit";
  pinId?: string;
  zoneId: string;
  x: number;
  y: number;
  label: string;
  memo: string;
  color: string;
};

type PickTarget = {
  kind: "create" | "edit";
  pinId?: string;
  zoneId: string;
  draft?: EditorDraft;
};

interface StorageResponse {
  ok?: boolean;
  mode?: StorageMode;
  zones?: StorageZone[];
  pins?: StoragePin[];
  error?: string;
  pin?: StoragePin;
  zone?: StorageZone;
  revision?: Revision;
  bonus?: { granted?: boolean; balls?: number };
  id?: string;
}

export default function StoragePage() {
  const { data: wikiData, editUnlocked, authorName, showToast, uploadImage, addRevision } = useWiki();

  const [mode, setMode] = useState<StorageMode>("local");
  const [zones, setZones] = useState<StorageZone[]>([]);
  const [pins, setPins] = useState<StoragePin[]>([]);
  const [loading, setLoading] = useState(true);
  const [zoneId, setZoneId] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // /storage?zone=..&pin=.. 로 넘어왔을 때 강조를 유지할 핀
  const [jumpPinId, setJumpPinId] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [picker, setPicker] = useState<PickTarget | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const [zoneSheet, setZoneSheet] = useState(false);
  const [zoneName, setZoneName] = useState("");
  const [zoneDesc, setZoneDesc] = useState("");
  const [zoneFile, setZoneFile] = useState<File | null>(null);
  const [zonePreview, setZonePreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // ── 초기 로드: Supabase API → (로컬 모드면) localStorage 덮어쓰기 ─────────────
  useEffect(() => {
    let alive = true;
    fetch("/api/storage", { cache: "no-store", credentials: "same-origin" })
      .then((r) => r.json())
      .then((j: StorageResponse) => {
        if (!alive || !j?.ok) return;
        let zs = Array.isArray(j.zones) ? j.zones : [];
        let ps = Array.isArray(j.pins) ? j.pins : [];
        const m: StorageMode = j.mode === "supabase" ? "supabase" : "local";
        if (m === "local") {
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
        // /storage?zone=<zoneId>&pin=<pinId> 쿼리로 들어오면 해당 구역·핀을 자동 선택·강조
        let qZone = "";
        let qPin = "";
        try {
          const sp = new URLSearchParams(window.location.search);
          qZone = sp.get("zone") ?? "";
          qPin = sp.get("pin") ?? "";
        } catch {
          /* ignore */
        }
        const queryPin = qPin ? ps.find((p) => p.id === qPin) : undefined;
        const queryZone = qZone && zs.some((z) => z.id === qZone) ? qZone : queryPin?.zoneId ?? "";
        setMode(m);
        setZones(zs);
        setPins(ps);
        setZoneId((prev) => queryZone || (prev && zs.some((z) => z.id === prev) ? prev : zs[0]?.id ?? ""));
        if (queryPin && (!queryZone || queryPin.zoneId === queryZone)) {
          setSelectedId(queryPin.id);
          setJumpPinId(queryPin.id);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!zoneSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoneSheet(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoneSheet]);

  useEffect(() => {
    if (!editor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditor(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor]);

  const persistLocal = useCallback((nextZones: StorageZone[], nextPins: StoragePin[]) => {
    try {
      localStorage.setItem(LS_STORAGE, JSON.stringify({ zones: nextZones, pins: nextPins }));
    } catch {
      showToast("브라우저 저장 공간이 부족해 저장하지 못했어요.", "error");
    }
  }, [showToast]);

  const callApi = useCallback(async (action: string, payload: Record<string, unknown>) => {
    try {
      const res = await fetch("/api/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action, payload }),
      });
      const json = (await res.json().catch(() => ({ ok: false, error: "서버 응답을 읽지 못했습니다." }))) as StorageResponse;
      return json;
    } catch {
      return { ok: false, error: "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요." } as StorageResponse;
    }
  }, []);

  const localRevision = useCallback(
    (input: {
      entityId: string;
      entityTitle: string;
      action: string;
      authorName: string;
      summary: string | null;
      snapshot: unknown;
    }): Revision => ({
      id: localId("rev"),
      entityType: "storage",
      entityId: input.entityId,
      entityTitle: input.entityTitle,
      action: input.action,
      authorName: input.authorName,
      photoCount: 0,
      summary: input.summary,
      snapshot: input.snapshot,
      createdAt: new Date().toISOString(),
    }),
    [],
  );

  const currentZone = useMemo(
    () => zones.find((z) => z.id === zoneId) ?? zones[0] ?? null,
    [zones, zoneId],
  );

  const zonePins = useMemo(
    () => pins.filter((p) => p.zoneId === currentZone?.id),
    [pins, currentZone?.id],
  );

  const numbered = useMemo(() => zonePins.map((pin, i) => ({ pin, no: i + 1 })), [zonePins]);

  const selected = useMemo(() => pins.find((p) => p.id === selectedId) ?? null, [pins, selectedId]);
  const selectedZone = useMemo(
    () => (selected ? zones.find((z) => z.id === selected.zoneId) : undefined),
    [zones, selected],
  );
  const selectedRelatedMenus = useMemo(
    () => (selected ? matchMenusForStoragePin(selected, selectedZone, wikiData.menus) : []),
    [selected, selectedZone, wikiData.menus],
  );

  const normalizedQuery = normalizeStorageText(query);
  const matchesQuery = useCallback(
    (pin: StoragePin) => {
      if (!normalizedQuery) return true;
      return normalizeStorageText(`${pin.label} ${pin.memo ?? ""}`).includes(normalizedQuery);
    },
    [normalizedQuery],
  );
  const visible = useMemo(() => numbered.filter(({ pin }) => matchesQuery(pin)), [numbered, matchesQuery]);
  const denseZone = zonePins.length > 10;

  // ── 핀 선택 / 편집 흐름 ──────────────────────────────────────────────────
  const requireEdit = useCallback(() => {
    if (editUnlocked && authorName) return true;
    showToast("먼저 편집 잠금을 풀고 닉네임을 입력해 주세요.", "error");
    requestUnlock();
    return false;
  }, [editUnlocked, authorName, showToast]);

  const startAddPin = () => {
    if (!requireEdit()) return;
    if (!currentZone) return;
    setSelectedId(null);
    setEditor(null);
    setConfirmDelete(false);
    setPicker({ kind: "create", zoneId: currentZone.id });
  };

  const openEdit = (pin: StoragePin) => {
    setSelectedId(null);
    setConfirmDelete(false);
    setEditor({
      kind: "edit",
      pinId: pin.id,
      zoneId: pin.zoneId,
      x: pin.x,
      y: pin.y,
      label: pin.label,
      memo: pin.memo ?? "",
      color: pin.color,
    });
  };

  const startMove = (pin: StoragePin) => {
    setSelectedId(null);
    setConfirmDelete(false);
    setEditor(null);
    setPicker({
      kind: "edit",
      pinId: pin.id,
      zoneId: pin.zoneId,
      draft: {
        kind: "edit",
        pinId: pin.id,
        zoneId: pin.zoneId,
        x: pin.x,
        y: pin.y,
        label: pin.label,
        memo: pin.memo ?? "",
        color: pin.color,
      },
    });
  };

  const repickPosition = () => {
    if (!editor || editor.kind !== "edit" || !editor.pinId) return;
    const draft = editor;
    setEditor(null);
    setPicker({ kind: "edit", pinId: draft.pinId, zoneId: draft.zoneId, draft });
  };

  const cancelPick = () => {
    const target = picker;
    setPicker(null);
    if (target?.kind === "edit") {
      if (target.draft) setEditor(target.draft);
      else if (target.pinId) setSelectedId(target.pinId);
    }
  };

  // 기존 핀 위치 이동: 지도 탭 즉시 pin.update 로 새 좌표를 저장한다(별도 저장 버튼 없음).
  const relocatePin = async (pin: StoragePin, x: number, y: number, draft?: EditorDraft) => {
    if (busy) return;
    if (!requireEdit()) {
      setPicker(null);
      return;
    }
    const label = (draft?.label ?? pin.label).trim() || pin.label;
    const memo = (draft?.memo ?? pin.memo ?? "").trim();
    const color = draft?.color ?? pin.color;
    const zoneTitleForMove = zones.find((z) => z.id === pin.zoneId)?.name ?? currentZone?.name ?? "재료 지도";
    setPicker(null);
    setBusy(true);
    try {
      if (mode === "supabase") {
        const res = await callApi("pin.update", { id: pin.id, label, memo, x, y, color, authorName });
        if (!res.ok || !res.pin || !res.revision) {
          showToast(res.error || "위치 저장에 실패했어요.", "error");
          setEditor({ kind: "edit", pinId: pin.id, zoneId: pin.zoneId, x, y, label, memo, color });
          return;
        }
        const savedPin = res.pin;
        setPins((prev) => prev.map((p) => (p.id === savedPin.id ? savedPin : p)));
        addRevision(res.revision);
        setZoneId(pin.zoneId);
        setEditor(null);
        setSelectedId(null);
        setJumpPinId(savedPin.id);
        showToast(res.bonus?.granted ? "위치를 옮겼어요 📍 🔴 수정 보너스! 몬스터볼 +1" : "위치를 옮겼어요 📍");
        return;
      }

      // 로컬 저장 모드
      const now = new Date().toISOString();
      const positionChanged = Math.abs(x - pin.x) > 0.05 || Math.abs(y - pin.y) > 0.05;
      const textChanged = label !== pin.label || memo !== (pin.memo ?? "") || color !== pin.color;
      const updatedPin: StoragePin = {
        ...pin,
        label,
        memo: memo || null,
        x,
        y,
        color,
        updatedAt: now,
        updatedBy: authorName,
      };
      const nextPins = pins.map((p) => (p.id === updatedPin.id ? updatedPin : p));
      setPins(nextPins);
      persistLocal(zones, nextPins);
      const parts: string[] = [];
      if (positionChanged) {
        parts.push(`위치 (${Math.round(pin.x)}%, ${Math.round(pin.y)}%) → (${Math.round(x)}%, ${Math.round(y)}%)`);
      }
      if (label !== pin.label) parts.push(`이름 '${pin.label}' → '${label}'`);
      if (memo !== (pin.memo ?? "")) parts.push("메모 변경");
      if (color !== pin.color) parts.push("색상 변경");
      addRevision(
        localRevision({
          entityId: pin.zoneId,
          entityTitle: zoneTitleForMove,
          action: positionChanged && !textChanged ? "위치 이동" : "저장 위치 수정",
          authorName,
          summary: `'${label}' 핀 ${parts.join(" · ") || "수정"}`,
          snapshot: updatedPin,
        }),
      );
      setZoneId(pin.zoneId);
      setEditor(null);
      setSelectedId(null);
      setJumpPinId(updatedPin.id);
      showToast("위치를 옮겼어요 📍");
    } finally {
      setBusy(false);
    }
  };

  const onPhotoClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (picker) {
      if (busy) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = clampPercent(((e.clientX - rect.left) / rect.width) * 100);
      const y = clampPercent(((e.clientY - rect.top) / rect.height) * 100);
      if (picker.kind === "create") {
        const countInZone = pins.filter((p) => p.zoneId === picker.zoneId).length;
        setEditor({
          kind: "create",
          zoneId: picker.zoneId,
          x,
          y,
          label: "",
          memo: "",
          color: nextPinColor(countInZone),
        });
        setPicker(null);
      } else {
        const existing = pins.find((p) => p.id === picker.pinId);
        if (existing) {
          // 기존 핀은 지도 터치 즉시 새 좌표로 저장(이름·메모 편집 중이면 그 값도 함께 반영)
          void relocatePin(existing, x, y, picker.draft);
        } else {
          setPicker(null);
        }
      }
      setSelectedId(null);
      return;
    }
    setSelectedId(null);
    setJumpPinId(null);
    setConfirmDelete(false);
  };

  // ── 저장 ────────────────────────────────────────────────────────────────
  const saveEditor = async () => {
    if (!editor || busy) return;
    if (!requireEdit()) return;
    const label = editor.label.trim();
    if (!label) {
      showToast("재료 이름을 입력해 주세요.", "error");
      return;
    }
    const memo = editor.memo.trim();
    setBusy(true);
    try {
      if (mode === "supabase") {
        const action = editor.kind === "create" ? "pin.create" : "pin.update";
        const payload =
          editor.kind === "create"
            ? {
                zoneId: editor.zoneId,
                label,
                memo,
                x: editor.x,
                y: editor.y,
                color: editor.color,
                authorName,
              }
            : {
                id: editor.pinId,
                label,
                memo,
                x: editor.x,
                y: editor.y,
                color: editor.color,
                authorName,
              };
        const res = await callApi(action, payload);
        if (!res.ok || !res.pin || !res.revision) {
          showToast(res.error || "저장에 실패했어요.", "error");
          return;
        }
        const savedPin = res.pin;
        setPins((prev) =>
          editor.kind === "create" ? [...prev, savedPin] : prev.map((p) => (p.id === savedPin.id ? savedPin : p)),
        );
        addRevision(res.revision);
        setZoneId(editor.zoneId);
        setEditor(null);
        setPicker(null);
        setSelectedId(savedPin.id);
        const pinSavedMsg =
          editor.kind === "create"
            ? `'${label}' 핀을 추가했어요! 기여자 명예의 전당에 반영됐어요 ✨`
            : `'${label}' 핀을 저장했어요. 기여자 명예의 전당에 반영됐어요 ✨`;
        showToast(res.bonus?.granted ? `${pinSavedMsg} 🔴 수정 보너스! 몬스터볼 +1` : pinSavedMsg);
        return;
      }

      // 로컬 저장 모드
      const now = new Date().toISOString();
      const zoneTitle = currentZone?.name ?? "재료 지도";
      if (editor.kind === "create") {
        const newPin: StoragePin = {
          id: localId("pin"),
          zoneId: editor.zoneId,
          label,
          memo: memo || null,
          x: editor.x,
          y: editor.y,
          color: editor.color,
          updatedAt: now,
          updatedBy: authorName,
          createdAt: now,
          createdBy: authorName,
        };
        const nextPins = [...pins, newPin];
        setPins(nextPins);
        persistLocal(zones, nextPins);
        addRevision(
          localRevision({
            entityId: editor.zoneId,
            entityTitle: zoneTitle,
            action: "저장 위치 추가",
            authorName,
            summary: `'${label}' 핀 추가 (${Math.round(editor.x)}%, ${Math.round(editor.y)}%)`,
            snapshot: newPin,
          }),
        );
        setEditor(null);
        setPicker(null);
        setSelectedId(newPin.id);
        showToast(`'${label}' 핀을 추가했어요! 📍`);
        return;
      }

      const existing = pins.find((p) => p.id === editor.pinId);
      if (!existing) {
        showToast("핀을 찾을 수 없어요.", "error");
        return;
      }
      const positionChanged = Math.abs(editor.x - existing.x) > 0.05 || Math.abs(editor.y - existing.y) > 0.05;
      const textChanged =
        label !== existing.label || memo !== (existing.memo ?? "") || editor.color !== existing.color;
      const updatedPin: StoragePin = {
        ...existing,
        label,
        memo: memo || null,
        x: editor.x,
        y: editor.y,
        color: editor.color,
        updatedAt: now,
        updatedBy: authorName,
      };
      const nextPins = pins.map((p) => (p.id === updatedPin.id ? updatedPin : p));
      setPins(nextPins);
      persistLocal(zones, nextPins);
      const parts: string[] = [];
      if (positionChanged) {
        parts.push(`위치 (${Math.round(existing.x)}%, ${Math.round(existing.y)}%) → (${Math.round(editor.x)}%, ${Math.round(editor.y)}%)`);
      }
      if (label !== existing.label) parts.push(`이름 '${existing.label}' → '${label}'`);
      if (memo !== (existing.memo ?? "")) parts.push("메모 변경");
      if (editor.color !== existing.color) parts.push("색상 변경");
      addRevision(
        localRevision({
          entityId: existing.zoneId,
          entityTitle: zoneTitle,
          action: positionChanged && !textChanged ? "위치 이동" : "저장 위치 수정",
          authorName,
          summary: `'${label}' 핀 ${parts.join(" · ") || "수정"}`,
          snapshot: updatedPin,
        }),
      );
      setEditor(null);
      setPicker(null);
      setSelectedId(updatedPin.id);
      showToast(`'${label}' 핀을 저장했어요. ✨`);
    } finally {
      setBusy(false);
    }
  };

  const deletePin = async (pin: StoragePin) => {
    if (busy) return;
    if (!requireEdit()) return;
    setBusy(true);
    let bonusGranted = false;
    try {
      if (mode === "supabase") {
        const res = await callApi("pin.delete", { id: pin.id, authorName });
        if (!res.ok || !res.revision) {
          showToast(res.error || "삭제에 실패했어요.", "error");
          return;
        }
        bonusGranted = Boolean(res.bonus?.granted);
        setPins((prev) => prev.filter((p) => p.id !== pin.id));
        addRevision(res.revision);
      } else {
        const nextPins = pins.filter((p) => p.id !== pin.id);
        setPins(nextPins);
        persistLocal(zones, nextPins);
        addRevision(
          localRevision({
            entityId: pin.zoneId,
            entityTitle: currentZone?.name ?? "재료 지도",
            action: "저장 위치 삭제",
            authorName,
            summary: `'${pin.label}' 핀 삭제`,
            snapshot: pin,
          }),
        );
      }
      setSelectedId(null);
      setEditor(null);
      setConfirmDelete(false);
      showToast(
        bonusGranted ? `'${pin.label}' 핀을 삭제했어요. 🔴 수정 보너스! 몬스터볼 +1` : `'${pin.label}' 핀을 삭제했어요.`,
        "info",
      );
    } finally {
      setBusy(false);
    }
  };

  // ── 새 구역 사진 추가 ────────────────────────────────────────────────────
  const openZoneSheet = () => {
    if (!requireEdit()) return;
    setZoneName("");
    setZoneDesc("");
    setZoneFile(null);
    setZonePreview(null);
    if (fileRef.current) fileRef.current.value = "";
    setZoneSheet(true);
  };

  const onPickZoneFile = (file: File | null) => {
    setZoneFile(file);
    if (!file) {
      setZonePreview(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setZonePreview(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const saveZone = async () => {
    if (busy) return;
    if (!requireEdit()) return;
    const name = zoneName.trim();
    if (!name) {
      showToast("구역 이름을 입력해 주세요.", "error");
      return;
    }
    if (!zoneFile) {
      showToast("구역 사진을 선택해 주세요.", "error");
      return;
    }
    setBusy(true);
    let zoneBonusGranted = false;
    try {
      const imageUrl = await uploadImage(zoneFile, "storage");
      if (!imageUrl) return;
      const description = zoneDesc.trim();
      if (mode === "supabase") {
        const res = await callApi("zone.create", { name, description, imageUrl, authorName });
        if (!res.ok || !res.zone || !res.revision) {
          showToast(res.error || "구역 추가에 실패했어요.", "error");
          return;
        }
        zoneBonusGranted = Boolean(res.bonus?.granted);
        const newZone = res.zone;
        setZones((prev) => [...prev, newZone].sort((a, b) => a.sortOrder - b.sortOrder));
        setZoneId(newZone.id);
        addRevision(res.revision);
      } else {
        const now = new Date().toISOString();
        const newZone: StorageZone = {
          id: localId("zone"),
          name,
          description: description || null,
          imageUrl,
          sortOrder: zones.length + 1,
          createdAt: now,
          updatedAt: now,
        };
        const nextZones = [...zones, newZone];
        setZones(nextZones);
        persistLocal(nextZones, pins);
        addRevision(
          localRevision({
            entityId: newZone.id,
            entityTitle: newZone.name,
            action: "재료 지도 사진 추가",
            authorName,
            summary: `새 구역 '${name}' 사진 추가`,
            snapshot: newZone,
          }),
        );
        setZoneId(newZone.id);
      }
      setZoneSheet(false);
      setZoneName("");
      setZoneDesc("");
      setZoneFile(null);
      setZonePreview(null);
      setQuery("");
      showToast(
        zoneBonusGranted ? `'${name}' 구역을 추가했어요! 📷 🔴 수정 보너스! 몬스터볼 +1` : `'${name}' 구역을 추가했어요! 📷`,
      );
    } finally {
      setBusy(false);
    }
  };

  const selectedColor = selected ? pinColor(selected.color) : null;
  const selectedNo = selected ? zonePins.findIndex((p) => p.id === selected.id) + 1 : 0;

  return (
    <div className="pb-4">
      {/* 헤더 */}
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-ink-900">📍 재료 지도</h1>
          <p className="mt-0.5 text-xs font-semibold text-ink-500">
            냉장고·선반·수납장·조리기 등 재료 저장 위치를 핀으로 표시해 둔 지도예요. 핀을 눌러 확인하세요.
          </p>
        </div>
        {editUnlocked ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
            ✏️ 편집 모드
          </span>
        ) : (
          <button
            type="button"
            onClick={() => requestUnlock()}
            className="shrink-0 rounded-full bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white active:scale-95"
          >
            🔒 편집 잠금 해제
          </button>
        )}
      </div>

      {/* 검색 바 */}
      <div className="sticky top-14 z-30 -mx-3 mb-3 border-b border-ink-100 bg-[#F6F6F9]/95 px-3 py-2 backdrop-blur sm:-mx-4 sm:px-4">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base" aria-hidden>
              🔍
            </span>
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="재료 검색 (예: 대패, 돈까스, 핫도그)"
              className="w-full rounded-2xl border-2 border-ink-200 bg-white py-2.5 pl-9 pr-9 text-sm font-semibold text-ink-900 outline-none transition placeholder:font-medium placeholder:text-ink-300 focus:border-brand-400"
              aria-label="재료 검색"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-ink-100 text-xs font-bold text-ink-500"
                aria-label="검색어 지우기"
              >
                ✕
              </button>
            )}
          </div>
          <span className="shrink-0 text-[11px] font-bold text-ink-400">
            {query.trim() ? `${visible.length}개 일치` : `핀 ${zonePins.length}개`}
          </span>
        </div>
      </div>

      {/* 편집 도구 */}
      {editUnlocked && (
        <div className="mx-auto mb-3 flex max-w-2xl flex-wrap gap-2">
          <button
            type="button"
            onClick={startAddPin}
            disabled={!!picker || !currentZone}
            className="flex-1 rounded-2xl bg-brand-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50"
          >
            ➕ 핀 추가
          </button>
          <button
            type="button"
            onClick={openZoneSheet}
            className="flex-1 rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-ink-700 shadow-sm ring-1 ring-ink-200 transition active:scale-[0.98]"
          >
            📷 새 구역 사진 추가
          </button>
        </div>
      )}

      {/* 위치 선택 안내 배너 */}
      {picker && (
        <div className="mx-auto mb-3 flex max-w-2xl items-center gap-2 rounded-2xl border-2 border-brand-300 bg-brand-50 px-4 py-3 text-sm font-bold text-brand-800">
          <span className="text-lg" aria-hidden>
            📍
          </span>
          <span className="min-w-0 flex-1 animate-pulse">
            {picker.kind === "create"
              ? "사진에서 저장할 위치를 터치하세요."
              : "사진에서 새 위치를 터치하면 바로 저장돼요."}
          </span>
          <button
            type="button"
            onClick={cancelPick}
            className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200 active:scale-95"
          >
            취소
          </button>
        </div>
      )}

      {loading ? (
        <div className="mx-auto max-w-2xl rounded-3xl bg-white px-5 py-16 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="animate-pulse text-sm font-bold text-ink-400">재료 지도를 불러오는 중…</p>
        </div>
      ) : !currentZone ? (
        <div className="mx-auto max-w-2xl rounded-3xl bg-white px-5 py-12 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-4xl">📍</p>
          <h2 className="mt-3 text-base font-extrabold text-ink-900">아직 등록된 구역 사진이 없어요</h2>
          <p className="mt-1 text-xs text-ink-500">편집 잠금을 풀고 &lsquo;📷 새 구역 사진 추가&rsquo;로 첫 재료 보관 구역 사진을 올려 보세요.</p>
        </div>
      ) : (
        <>
          {/* 구역 제목 + 전환 탭 */}
          <div className="mx-auto mb-2 flex max-w-2xl items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-ink-900">{currentZone.name}</h2>
              {currentZone.description && (
                <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-ink-500">{currentZone.description}</p>
              )}
            </div>
          </div>

          {zones.length > 1 && (
            <div className="mx-auto mb-2 grid max-w-2xl grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
              {zones.map((z) => {
                const active = z.id === currentZone.id;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => {
                      setZoneId(z.id);
                      setSelectedId(null);
                      setJumpPinId(null);
                      setEditor(null);
                      setPicker(null);
                      setConfirmDelete(false);
                    }}
                    className={`flex min-h-[40px] items-center gap-1.5 rounded-2xl px-3 py-2 text-left text-[11px] font-bold leading-tight transition active:scale-95 sm:shrink-0 sm:rounded-full sm:text-xs ${
                      active ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-200"
                    }`}
                  >
                    <span className="shrink-0 text-sm leading-none" aria-hidden>
                      {storageZoneEmoji(z)}
                    </span>
                    <span className="min-w-0 break-keep">{z.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 사진 + 핀 마커 */}
          <section className="mx-auto w-full max-w-2xl">
            <div className="relative overflow-hidden rounded-3xl bg-ink-900 shadow-card ring-1 ring-ink-100">
              <div
                className={`relative w-full select-none ${picker ? "cursor-crosshair" : ""}`}
                onClick={onPhotoClick}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentZone.imageUrl}
                  alt={`${currentZone.name} 사진`}
                  className="block h-auto w-full select-none"
                  draggable={false}
                />

                {numbered.map(({ pin, no }) => {
                  const c = pinColor(pin.color);
                  const isSelected = selectedId === pin.id;
                  const isJump = jumpPinId === pin.id;
                  const emphasized = isSelected || isJump;
                  const matched = !normalizedQuery || matchesQuery(pin);
                  const dimmed = !!normalizedQuery && !matched;
                  const highlighted = !!normalizedQuery && matched;
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={(e) => {
                        if (picker) return; // 위치 선택 중에는 사진 탭으로 좌표를 받는다
                        e.stopPropagation();
                        setConfirmDelete(false);
                        setJumpPinId(null);
                        setSelectedId(pin.id);
                      }}
                      aria-label={`${no}번 핀 ${pin.label}`}
                      className={`group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-all duration-150 ${
                        emphasized ? "z-30 scale-125" : highlighted ? "z-20 scale-110" : ""
                      } ${dimmed ? "opacity-25 grayscale" : ""}`}
                      style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                    >
                      <span
                        className={`relative flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-extrabold text-white shadow-lg ring-2 ring-white ${c.bg} ${
                          emphasized ? "ring-4 ring-amber-300" : highlighted ? "ring-4 ring-yellow-300" : ""
                        }`}
                      >
                        {no}
                        {((highlighted && !emphasized) || isJump) && (
                          <span className={`absolute inset-0 -z-10 animate-ping rounded-full ${c.bg} opacity-60`} aria-hidden />
                        )}
                      </span>
                      <span
                        className={`mt-0.5 truncate rounded shadow-sm ${
                          emphasized || highlighted
                            ? "max-w-[180px] bg-ink-900/90 px-2 py-0.5 text-[11px] font-extrabold leading-tight text-white backdrop-blur-sm"
                            : denseZone
                              ? "max-w-[68px] bg-white/95 px-1.5 py-0.5 text-[10px] font-bold leading-tight text-ink-800 ring-1 ring-ink-900/10"
                              : "max-w-[84px] rounded-md bg-ink-900/80 px-1.5 py-0.5 text-[10px] font-bold leading-tight text-white backdrop-blur-sm sm:max-w-[96px]"
                        }`}
                      >
                        {pin.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-2 text-center text-[10px] font-semibold text-ink-400">
              {editUnlocked
                ? "핀을 눌러 수정·이동·삭제할 수 있어요. 새 위치는 사진을 터치해 지정합니다."
                : "핀을 누르면 재료 이름·메모·마지막 수정 일시·수정한 사람을 볼 수 있어요."}
            </p>
          </section>

          {/* 핀 목록 */}
          <section className="mx-auto mt-4 w-full max-w-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-ink-900">
                {query.trim() ? `'${query.trim()}' 검색 결과` : "저장 위치 목록"}{" "}
                <span className="text-sm font-bold text-ink-400">{visible.length}개</span>
              </h2>
            </div>

            {visible.length === 0 ? (
              <div className="rounded-3xl bg-white px-5 py-8 text-center shadow-card ring-1 ring-ink-100/60">
                <p className="text-4xl" aria-hidden>
                  {query.trim() ? "🔍" : "📍"}
                </p>
                <p className="mt-2 text-sm font-extrabold text-ink-800">
                  {query.trim() ? "일치하는 저장 위치가 없어요" : "아직 저장 위치 핀이 없어요"}
                </p>
                <p className="mt-1 text-xs text-ink-500">
                  {query.trim()
                    ? "다른 재료 이름으로 검색해 보세요."
                    : editUnlocked
                      ? "위의 '➕ 핀 추가' 버튼으로 첫 핀을 찍어 보세요."
                      : "편집 잠금을 풀면 핀을 추가할 수 있어요."}
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {visible.map(({ pin, no }) => {
                  const c = pinColor(pin.color);
                  const active = selectedId === pin.id;
                  return (
                    <li key={pin.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(false);
                          setSelectedId(pin.id);
                        }}
                        className={`flex w-full items-start gap-3 rounded-2xl bg-white p-3 text-left shadow-card ring-1 transition active:scale-[0.99] ${
                          active ? "ring-2 ring-brand-400" : "ring-ink-100/60 hover:ring-ink-200"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white ${c.bg}`}
                        >
                          {no}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-extrabold text-ink-900">{pin.label}</p>
                            <span className="shrink-0 text-[10px] font-semibold text-ink-400">
                              {storageRelativeTime(pin.updatedAt)}
                            </span>
                          </div>
                          {pin.memo && (
                            <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-500">{pin.memo}</p>
                          )}
                          <p className="mt-1 text-[10px] font-semibold text-ink-400">
                            {storageAbsoluteTime(pin.updatedAt)} · ✏️ {pin.updatedBy}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* 핀 상세 시트 */}
      {selected && selectedColor && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-ink-900/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedId(null);
              setConfirmDelete(false);
            }
          }}
        >
          <div
            className="animate-pop max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
            role="dialog"
            aria-modal="true"
            aria-label="저장 위치 상세"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-ink-200 sm:hidden" aria-hidden />
            <div className="flex items-start gap-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white shadow ${selectedColor.bg}`}
              >
                {selectedNo}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-ink-400">
                  {currentZone?.name ?? "재료 지도"} · {selectedNo}번 핀
                </p>
                <h2 className="break-words text-xl font-extrabold leading-tight text-ink-900">{selected.label}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setConfirmDelete(false);
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-sm font-bold text-ink-500 active:scale-95"
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            {selected.memo && (
              <p className="mt-3 whitespace-pre-line rounded-2xl bg-ink-50 px-3.5 py-3 text-sm font-medium leading-relaxed text-ink-700">
                {selected.memo}
              </p>
            )}

            <dl className="mt-3 space-y-2 rounded-2xl border border-ink-100 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 font-bold text-ink-400">🕒 마지막 수정</dt>
                <dd className="font-bold text-ink-800">
                  {storageAbsoluteTime(selected.updatedAt)}{" "}
                  <span className="font-semibold text-ink-400">({storageRelativeTime(selected.updatedAt)})</span>
                </dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 font-bold text-ink-400">✏️ 수정한 사람</dt>
                <dd className="break-words font-bold text-ink-800">{selected.updatedBy}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="w-24 shrink-0 font-bold text-ink-400">📍 핀 위치</dt>
                <dd className="font-bold text-ink-800">
                  가로 {Math.round(selected.x)}% · 세로 {Math.round(selected.y)}%
                </dd>
              </div>
            </dl>

            {selectedRelatedMenus.length > 0 && (
              <div className="mt-4 rounded-2xl border border-brand-100 bg-brand-50/50 p-3">
                <p className="text-[11px] font-extrabold text-ink-700">
                  📖 이 재료 쓰는 레시피 ({selectedRelatedMenus.length}개)
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedRelatedMenus.slice(0, 12).map((m) => (
                    <Link
                      key={m.id}
                      href={`/recipe/${m.id}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-xs font-bold text-ink-800 ring-1 ring-brand-200 transition hover:bg-brand-50 active:scale-95"
                    >
                      <span>{m.name}</span>
                      <span className="text-[10px] text-brand-600">→</span>
                    </Link>
                  ))}
                  {selectedRelatedMenus.length > 12 && (
                    <span className="self-center px-1 text-[11px] font-semibold text-ink-400">
                      외 {selectedRelatedMenus.length - 12}개
                    </span>
                  )}
                </div>
              </div>
            )}

            {editUnlocked ? (
              <div className="mt-4 space-y-2">
                {confirmDelete ? (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3">
                    <p className="text-xs font-bold text-rose-700">&lsquo;{selected.label}&rsquo; 핀을 삭제할까요?</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="flex-1 rounded-xl bg-white px-3 py-2 text-xs font-bold text-ink-600 ring-1 ring-ink-200 active:scale-95"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => void deletePin(selected)}
                        disabled={busy}
                        className="flex-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-60"
                      >
                        {busy ? "삭제 중…" : "삭제하기"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(selected)}
                        className="rounded-2xl bg-brand-500 px-3 py-3 text-sm font-bold text-white shadow-sm active:scale-[0.98]"
                      >
                        ✏️ 이름·메모 수정
                      </button>
                      <button
                        type="button"
                        onClick={() => startMove(selected)}
                        className="rounded-2xl bg-sky-500 px-3 py-3 text-sm font-bold text-white shadow-sm active:scale-[0.98]"
                      >
                        📍 위치 이동
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="w-full rounded-2xl bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-600 ring-1 ring-rose-200 active:scale-[0.98]"
                    >
                      🗑 이 핀 삭제
                    </button>
                  </>
                )}
              </div>
            ) : (
              <p className="mt-4 rounded-2xl bg-ink-50 px-3.5 py-2.5 text-center text-[11px] font-semibold leading-relaxed text-ink-400">
                편집 잠금을 풀면 이 핀의 이름·메모·위치를 수정하거나 삭제할 수 있어요.
              </p>
            )}
          </div>
        </div>
      )}

      {/* 핀 편집 시트 */}
      {editor && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center bg-ink-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditor(null);
          }}
        >
          <div
            className="animate-pop max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
            role="dialog"
            aria-modal="true"
            aria-label="저장 위치 핀 편집"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-ink-200 sm:hidden" aria-hidden />
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 text-lg font-extrabold text-ink-900">
                {editor.kind === "create" ? "➕ 새 저장 위치 핀" : "✏️ 저장 위치 수정"}
              </h2>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-sm font-bold text-ink-500 active:scale-95"
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-ink-50 px-3.5 py-2.5 text-xs font-bold text-ink-600">
              <span>📍 위치</span>
              <span className="text-brand-600">
                가로 {Math.round(editor.x)}% · 세로 {Math.round(editor.y)}%
              </span>
              {editor.kind === "edit" && (
                <button
                  type="button"
                  onClick={repickPosition}
                  className="ml-auto rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200 active:scale-95"
                >
                  📍 지도에서 다시 고르기
                </button>
              )}
            </div>

            <label className="mt-4 block">
              <span className="text-xs font-extrabold text-ink-600">
                재료 / 칸 이름 <span className="text-rose-500">*</span>
              </span>
              <input
                autoFocus
                type="text"
                value={editor.label}
                onChange={(e) => setEditor((prev) => (prev ? { ...prev, label: e.target.value } : prev))}
                maxLength={40}
                placeholder="예: 대패, 왕돈까스"
                className="mt-1.5 w-full rounded-2xl border-2 border-ink-200 bg-white px-4 py-3 text-base font-bold text-ink-900 outline-none transition focus:border-brand-400"
              />
            </label>

            <label className="mt-3 block">
              <span className="text-xs font-extrabold text-ink-600">
                상세 메모 <span className="font-semibold text-ink-400">(선택)</span>
              </span>
              <textarea
                value={editor.memo}
                onChange={(e) => setEditor((prev) => (prev ? { ...prev, memo: e.target.value } : prev))}
                maxLength={200}
                rows={2}
                placeholder="예: 2단 왼쪽 바구니, 안쪽에 있음"
                className="mt-1.5 w-full resize-none rounded-2xl border-2 border-ink-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-800 outline-none transition focus:border-brand-400"
              />
            </label>

            <div className="mt-3">
              <span className="text-xs font-extrabold text-ink-600">핀 색상</span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {STORAGE_COLORS.map((c) => {
                  const active = editor.color === c.key;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setEditor((prev) => (prev ? { ...prev, color: c.key } : prev))}
                      className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold ring-1 ring-inset transition active:scale-95 ${
                        active ? `bg-white ${c.soft} ring-2` : "bg-ink-50 text-ink-500 ring-ink-200"
                      }`}
                    >
                      <span className={`h-3 w-3 rounded-full ${c.dot}`} aria-hidden />
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="flex-1 rounded-2xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void saveEditor()}
                disabled={busy}
                className="flex-[2] rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? "저장 중…" : "저장"}
              </button>
            </div>
            <p className="mt-2 text-center text-[10px] font-semibold text-ink-400">
              저장하면 현재 시각으로 마지막 수정이 갱신되고 &lsquo;{authorName}&rsquo; 이름으로 기록돼요.
            </p>
          </div>
        </div>
      )}

      {/* 새 구역 시트 */}
      {zoneSheet && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center bg-ink-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setZoneSheet(false);
          }}
        >
          <div
            className="animate-pop max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
            role="dialog"
            aria-modal="true"
            aria-label="새 구역 사진 추가"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-ink-200 sm:hidden" aria-hidden />
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 text-lg font-extrabold text-ink-900">📷 새 구역 사진 추가</h2>
              <button
                type="button"
                onClick={() => setZoneSheet(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-sm font-bold text-ink-500 active:scale-95"
                aria-label="닫기"
              >
                ✕
              </button>
            </div>
            <p className="mt-1 text-xs font-medium leading-relaxed text-ink-500">
              다른 냉장고·선반·수납장 사진을 추가해 구역별로 핀을 관리할 수 있어요.
            </p>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onPickZoneFile(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mt-3 block w-full overflow-hidden rounded-2xl border-2 border-dashed border-ink-200 bg-ink-50 transition active:scale-[0.99]"
            >
              {zonePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={zonePreview} alt="구역 사진 미리보기" className="h-44 w-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-1 px-4 py-8 text-ink-500">
                  <span className="text-3xl" aria-hidden>
                    📷
                  </span>
                  <span className="text-sm font-bold">구역 사진 선택하기</span>
                  <span className="text-[11px] text-ink-400">냉장고·선반·수납장 사진 (JPG·PNG·WEBP)</span>
                </div>
              )}
            </button>
            {zonePreview && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-1.5 w-full rounded-xl bg-ink-50 px-3 py-2 text-[11px] font-bold text-ink-500"
              >
                다른 사진으로 바꾸기
              </button>
            )}

            <label className="mt-3 block">
              <span className="text-xs font-extrabold text-ink-600">
                구역 이름 <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                maxLength={40}
                placeholder="예: 창고 선반, 음료 냉장고"
                className="mt-1.5 w-full rounded-2xl border-2 border-ink-200 bg-white px-4 py-3 text-base font-bold text-ink-900 outline-none transition focus:border-brand-400"
              />
            </label>

            <label className="mt-3 block">
              <span className="text-xs font-extrabold text-ink-600">
                설명 <span className="font-semibold text-ink-400">(선택)</span>
              </span>
              <input
                type="text"
                value={zoneDesc}
                onChange={(e) => setZoneDesc(e.target.value)}
                maxLength={200}
                placeholder="예: 2층 창고, 4단 선반"
                className="mt-1.5 w-full rounded-2xl border-2 border-ink-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-800 outline-none transition focus:border-brand-400"
              />
            </label>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setZoneSheet(false)}
                className="flex-1 rounded-2xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void saveZone()}
                disabled={busy}
                className="flex-[2] rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? "추가 중…" : "구역 추가"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
