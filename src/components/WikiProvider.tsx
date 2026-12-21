"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { compressImage, fileToDataUrl } from "@/lib/image";
import type { Guideline, MenuItem, Revision, WikiData } from "@/lib/types";

const LS_STATE = "geto:local:v1";
const LS_AUTHOR = "geto:author";
const LS_STORE_PIN = "geto_store_pin_verified";

type LoginCreds = { pin?: string; nickname: string; password: string };
export type BonusInfo = { granted: boolean; balls: number; kind?: string };

type ToastTone = "ok" | "error" | "info";
interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface WikiContextValue {
  data: WikiData;
  hydrated: boolean;
  editUnlocked: boolean;
  authorName: string;
  /** 이 기기에서 매장 PIN 인증이 완료됐는지 (로그인 모달에서 PIN 칸 숨김용) */
  pinVerified: boolean;
  toast: ToastState | null;
  showToast: (message: string, tone?: ToastTone) => void;
  login: (creds: LoginCreds) => Promise<{ ok: boolean; error?: string; authorName?: string; pinRequired?: boolean }>;
  lock: () => Promise<void>;
  setAuthorName: (name: string) => void;
  saveMenu: (
    menu: MenuItem,
    opts: { summary?: string; photoCount?: number },
  ) => Promise<boolean>;
  saveGuideline: (
    guideline: Guideline,
    opts: { isNew?: boolean; summary?: string },
  ) => Promise<boolean>;
  deleteGuideline: (guideline: Guideline, summary?: string) => Promise<boolean>;
  reorderGuidelines: (ordered: Guideline[], movedTitle?: string) => Promise<boolean>;
  restoreRevision: (revisionId: string) => Promise<{ ok: boolean; error?: string }>;
  uploadImage: (file: File, folder?: string) => Promise<string | null>;
  revisionCountFor: (type: "menu" | "guideline", id: string) => number;
  addRevision: (rev: Revision) => void;
}

const WikiContext = createContext<WikiContextValue | null>(null);

function localId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function sortGuidelines(list: Guideline[]): Guideline[] {
  return [...list].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function WikiProvider({ initialData, children }: { initialData: WikiData; children: ReactNode }) {
  const [data, setData] = useState<WikiData>(initialData);
  const [hydrated, setHydrated] = useState(false);
  const [editUnlocked, setEditUnlocked] = useState(false);
  const [authorName, setAuthorNameState] = useState("");
  const [pinVerified, setPinVerified] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const dirtyRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authorRef = useRef("");
  const unlockedRef = useRef(false);

  useEffect(() => {
    authorRef.current = authorName;
  }, [authorName]);
  useEffect(() => {
    unlockedRef.current = editUnlocked;
  }, [editUnlocked]);

  const showToast = useCallback((message: string, tone: ToastTone = "ok") => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  // ── 초기 hydration: 작성자 이름 + 편집 세션 + 로컬 저장본 ──────────────────
  useEffect(() => {
    let alive = true;
    try {
      const savedAuthor = localStorage.getItem(LS_AUTHOR);
      if (savedAuthor) {
        if (alive) setAuthorNameState(savedAuthor);
        authorRef.current = savedAuthor;
      }
      if (localStorage.getItem(LS_STORE_PIN) === "1") setPinVerified(true);
    } catch {
      /* ignore */
    }

    fetch("/api/auth/session", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((j: { unlocked?: boolean; authorName?: string; pinVerified?: boolean }) => {
        if (!alive) return;
        // 서버의 기기 인증 쿠키 상태를 우선한다 (쿠키가 사라졌으면 PIN 칸을 다시 보여줌)
        const pinOk = Boolean(j?.pinVerified);
        setPinVerified(pinOk);
        try {
          if (pinOk) localStorage.setItem(LS_STORE_PIN, "1");
          else localStorage.removeItem(LS_STORE_PIN);
        } catch {
          /* ignore */
        }
        if (j?.unlocked) {
          setEditUnlocked(true);
          unlockedRef.current = true;
          const name = typeof j.authorName === "string" ? j.authorName.trim() : "";
          if (name) {
            // 서버 세션에 서명된 닉네임을 우선 사용한다 (타인 닉네임 사칭 방지)
            setAuthorNameState(name);
            authorRef.current = name;
            try {
              localStorage.setItem(LS_AUTHOR, name);
            } catch {
              /* ignore */
            }
          }
        }
      })
      .catch(() => undefined);

    if (initialData.mode === "local") {
      try {
        const raw = localStorage.getItem(LS_STATE);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<WikiData>;
          if (parsed && parsed.version === initialData.version && Array.isArray(parsed.menus)) {
            setData((prev) => ({
              ...prev,
              menus: parsed.menus ?? prev.menus,
              archive: parsed.archive ?? prev.archive,
              guidelines: sortGuidelines(parsed.guidelines ?? prev.guidelines),
              revisions: parsed.revisions ?? [],
            }));
          }
        }
      } catch {
        /* ignore corrupted storage */
      }
    }
    setHydrated(true);
    return () => {
      alive = false;
    };
  }, [initialData]);

  // ── 로컬 모드: 변경 시 localStorage 저장 ──────────────────────────────────
  useEffect(() => {
    if (!hydrated || data.mode !== "local" || !dirtyRef.current) return;
    try {
      localStorage.setItem(
        LS_STATE,
        JSON.stringify({
          version: data.version,
          menus: data.menus,
          archive: data.archive,
          guidelines: data.guidelines,
          revisions: data.revisions,
        }),
      );
    } catch {
      showToast("브라우저 저장 공간이 부족해 저장하지 못했어요. 사진을 줄이거나 Supabase를 연결해 주세요.", "error");
    }
  }, [data, hydrated, showToast]);

  // ── 로그인 (매장 PIN 1회 기기 기억 + 닉네임 + 개인 비밀번호) ─────────────
  const login = useCallback(async (creds: LoginCreds) => {
    try {
      const res = await fetch("/api/auth/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(creds),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; authorName?: string; pinRequired?: boolean };
      if (res.ok && json.ok) {
        const name = String(json.authorName ?? creds.nickname).trim().slice(0, 20);
        setEditUnlocked(true);
        unlockedRef.current = true;
        setPinVerified(true);
        setAuthorNameState(name);
        authorRef.current = name;
        try {
          localStorage.setItem(LS_AUTHOR, name);
          localStorage.setItem(LS_STORE_PIN, "1");
        } catch {
          /* ignore */
        }
        return { ok: true, authorName: name };
      }
      return { ok: false, error: json.error || "로그인에 실패했어요.", pinRequired: Boolean(json.pinRequired) };
    } catch {
      return { ok: false, error: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." };
    }
  }, []);

  const lock = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      /* ignore */
    }
    setEditUnlocked(false);
    unlockedRef.current = false;
    showToast("편집 잠금을 다시 걸었어요.", "info");
  }, [showToast]);

  const setAuthorName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 20);
    setAuthorNameState(trimmed);
    authorRef.current = trimmed;
    try {
      if (trimmed) localStorage.setItem(LS_AUTHOR, trimmed);
    } catch {
      /* ignore */
    }
  }, []);

  // ── 서버 API 공통 ────────────────────────────────────────────────────────
  const postWiki = useCallback(async <T,>(action: string, payload: Record<string, unknown>): Promise<{ ok: boolean; error?: string } & T> => {
    const res = await fetch("/api/wiki", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action, payload }),
    });
    const json = await res.json().catch(() => ({ ok: false, error: "서버 응답을 읽지 못했습니다." }));
    if (res.status === 401) {
      setEditUnlocked(false);
      unlockedRef.current = false;
    }
    return json as { ok: boolean; error?: string } & T;
  }, []);

  // ── 레시피 저장 ──────────────────────────────────────────────────────────
  const saveMenu = useCallback(
    async (menu: MenuItem, opts: { summary?: string; photoCount?: number }) => {
      if (!unlockedRef.current || !authorRef.current) {
        showToast("먼저 편집 잠금을 풀고 닉네임을 입력해 주세요.", "error");
        return false;
      }
      const author = authorRef.current;
      const photoCount = Math.max(0, opts.photoCount ?? 0);
      const summary = opts.summary?.trim() || null;
      const updated: MenuItem = { ...menu, authorName: author, updatedAt: nowIso() };

      if (data.mode === "supabase") {
        const res = await postWiki<{ menu?: MenuItem; revision?: Revision; bonus?: BonusInfo }>("menu.save", {
          menu: updated,
          authorName: author,
          summary,
          photoCount,
        });
        if (!res.ok || !res.menu || !res.revision) {
          showToast(res.error || "저장에 실패했어요.", "error");
          return false;
        }
        const saved = res.menu;
        const rev = res.revision;
        dirtyRef.current = true;
        setData((prev) => ({
          ...prev,
          menus: saved.archived ? prev.menus : prev.menus.map((m) => (m.id === saved.id ? saved : m)),
          archive: saved.archived ? prev.archive.map((m) => (m.id === saved.id ? saved : m)) : prev.archive,
          revisions: [rev, ...prev.revisions],
        }));
        showToast(
          res.bonus?.granted
            ? "레시피 저장 완료! 🔴 레시피 수정 보너스! 몬스터볼 +1"
            : "레시피를 저장했어요. 기여자 명예의 전당에 반영됐어요! ✨",
        );
        return true;
      }

      const rev: Revision = {
        id: localId("rev"),
        entityType: "menu",
        entityId: updated.id,
        entityTitle: updated.name,
        action: photoCount > 0 ? "레시피 수정 (+사진)" : "레시피 수정",
        authorName: author,
        photoCount,
        summary,
        snapshot: updated,
        createdAt: nowIso(),
      };
      dirtyRef.current = true;
      setData((prev) => ({
        ...prev,
        menus: updated.archived ? prev.menus : prev.menus.map((m) => (m.id === updated.id ? updated : m)),
        archive: updated.archived ? prev.archive.map((m) => (m.id === updated.id ? updated : m)) : prev.archive,
        revisions: [rev, ...prev.revisions],
      }));
      showToast("레시피를 저장했어요. 기여자 명예의 전당에 반영됐어요! ✨");
      return true;
    },
    [data.mode, postWiki, showToast],
  );

  // ── 가이드라인 저장/삭제/순서 ────────────────────────────────────────────
  const saveGuideline = useCallback(
    async (guideline: Guideline, opts: { isNew?: boolean; summary?: string }) => {
      if (!unlockedRef.current || !authorRef.current) {
        showToast("먼저 편집 잠금을 풀고 닉네임을 입력해 주세요.", "error");
        return false;
      }
      const author = authorRef.current;
      const isNew = Boolean(opts.isNew);
      const summary = opts.summary?.trim() || null;
      const updated: Guideline = { ...guideline, authorName: author, updatedAt: nowIso() };

      if (data.mode === "supabase") {
        const res = await postWiki<{ guideline?: Guideline; revision?: Revision; bonus?: BonusInfo }>("guideline.save", {
          guideline: updated,
          isNew,
          authorName: author,
          summary,
        });
        if (!res.ok || !res.guideline || !res.revision) {
          showToast(res.error || "저장에 실패했어요.", "error");
          return false;
        }
        const saved = res.guideline;
        const rev = res.revision;
        dirtyRef.current = true;
        setData((prev) => ({
          ...prev,
          guidelines: sortGuidelines(
            isNew ? [...prev.guidelines, saved] : prev.guidelines.map((g) => (g.id === saved.id ? saved : g)),
          ),
          revisions: [rev, ...prev.revisions],
        }));
        const base = isNew ? "새 가이드라인을 추가했어요! ✨" : "가이드라인을 저장했어요! ✨";
        showToast(res.bonus?.granted ? `${base} 🔴 수정 보너스! 몬스터볼 +1` : base);
        return true;
      }

      const rev: Revision = {
        id: localId("rev"),
        entityType: "guideline",
        entityId: updated.id,
        entityTitle: updated.title,
        action: isNew ? "가이드라인 추가" : "가이드라인 수정",
        authorName: author,
        photoCount: 0,
        summary,
        snapshot: updated,
        createdAt: nowIso(),
      };
      dirtyRef.current = true;
      setData((prev) => ({
        ...prev,
        guidelines: sortGuidelines(
          isNew ? [...prev.guidelines, updated] : prev.guidelines.map((g) => (g.id === updated.id ? updated : g)),
        ),
        revisions: [rev, ...prev.revisions],
      }));
      showToast(isNew ? "새 가이드라인을 추가했어요! ✨" : "가이드라인을 저장했어요! ✨");
      return true;
    },
    [data.mode, postWiki, showToast],
  );

  const deleteGuideline = useCallback(
    async (guideline: Guideline, summary?: string) => {
      if (!unlockedRef.current || !authorRef.current) {
        showToast("먼저 편집 잠금을 풀고 닉네임을 입력해 주세요.", "error");
        return false;
      }
      const author = authorRef.current;
      if (data.mode === "supabase") {
        const res = await postWiki<{ revision?: Revision; bonus?: BonusInfo }>("guideline.delete", {
          id: guideline.id,
          title: guideline.title,
          authorName: author,
          summary: summary?.trim() || null,
          guideline,
        });
        if (!res.ok || !res.revision) {
          showToast(res.error || "삭제에 실패했어요.", "error");
          return false;
        }
        const rev = res.revision;
        dirtyRef.current = true;
        setData((prev) => ({
          ...prev,
          guidelines: prev.guidelines.filter((g) => g.id !== guideline.id),
          revisions: [rev, ...prev.revisions],
        }));
        showToast(
          res.bonus?.granted
            ? `'${guideline.title}' 탭을 삭제했어요. 🔴 수정 보너스! 몬스터볼 +1`
            : `'${guideline.title}' 탭을 삭제했어요. 역사에서 되돌릴 수 있어요.`,
          "info",
        );
        return true;
      }
      const rev: Revision = {
        id: localId("rev"),
        entityType: "guideline",
        entityId: guideline.id,
        entityTitle: guideline.title,
        action: "가이드라인 삭제",
        authorName: author,
        photoCount: 0,
        summary: summary?.trim() || null,
        snapshot: guideline,
        createdAt: nowIso(),
      };
      dirtyRef.current = true;
      setData((prev) => ({
        ...prev,
        guidelines: prev.guidelines.filter((g) => g.id !== guideline.id),
        revisions: [rev, ...prev.revisions],
      }));
      showToast(`'${guideline.title}' 탭을 삭제했어요. 역사에서 되돌릴 수 있어요.`, "info");
      return true;
    },
    [data.mode, postWiki, showToast],
  );

  const reorderGuidelines = useCallback(
    async (ordered: Guideline[], movedTitle?: string) => {
      if (!unlockedRef.current || !authorRef.current) {
        showToast("먼저 편집 잠금을 풀고 닉네임을 입력해 주세요.", "error");
        return false;
      }
      const author = authorRef.current;
      const normalized = ordered.map((g, i) => ({ ...g, sortOrder: i + 1 }));

      if (data.mode === "supabase") {
        const res = await postWiki<{ revisions?: Guideline[]; revision?: Revision; bonus?: BonusInfo }>("guideline.reorder", {
          guidelines: normalized,
          authorName: author,
        });
        if (!res.ok || !res.revision) {
          showToast(res.error || "순서 변경에 실패했어요.", "error");
          return false;
        }
        const rev = res.revision;
        dirtyRef.current = true;
        setData((prev) => ({
          ...prev,
          guidelines: sortGuidelines(normalized),
          revisions: [rev, ...prev.revisions],
        }));
        const base = movedTitle ? `'${movedTitle}' 순서를 옮겼어요.` : "순서를 변경했어요.";
        showToast(res.bonus?.granted ? `${base} 🔴 수정 보너스! 몬스터볼 +1` : base);
        return true;
      }

      const rev: Revision = {
        id: localId("rev"),
        entityType: "guideline",
        entityId: "order",
        entityTitle: "가이드라인 순서",
        action: "순서 변경",
        authorName: author,
        photoCount: 0,
        summary: normalized.map((g) => g.title).join(" → "),
        snapshot: normalized,
        createdAt: nowIso(),
      };
      dirtyRef.current = true;
      setData((prev) => ({
        ...prev,
        guidelines: sortGuidelines(normalized),
        revisions: [rev, ...prev.revisions],
      }));
      showToast(movedTitle ? `'${movedTitle}' 순서를 옮겼어요.` : "순서를 변경했어요.");
      return true;
    },
    [data.mode, postWiki, showToast],
  );

  // ── 되돌리기 (append-only: 복구 행위도 새 revision "버전 복구"로 쌓임) ─────
  const restoreRevision = useCallback(
    async (revisionId: string) => {
      if (!unlockedRef.current || !authorRef.current) {
        return { ok: false, error: "먼저 편집 잠금을 풀고 닉네임을 입력해 주세요." };
      }
      const author = authorRef.current;
      if (data.mode === "supabase") {
        const res = await postWiki<{
          entityType?: "menu" | "guideline";
          mode?: "single" | "order";
          entity?: MenuItem | Guideline;
          guidelines?: Guideline[];
          revision?: Revision;
          bonus?: BonusInfo;
        }>("revision.restore", { revisionId, authorName: author });
        if (!res.ok || !res.revision || !res.entityType) {
          return { ok: false, error: res.error || "되돌리기에 실패했어요." };
        }
        const rev = res.revision;
        dirtyRef.current = true;
        if (res.mode === "order" && Array.isArray(res.guidelines)) {
          const list = res.guidelines;
          setData((prev) => ({
            ...prev,
            guidelines: sortGuidelines(
              list.map((g) => {
                const existing = prev.guidelines.find((p) => p.id === g.id);
                return existing ? { ...existing, sortOrder: g.sortOrder } : g;
              }),
            ),
            revisions: [rev, ...prev.revisions],
          }));
        } else if (res.entityType === "menu" && res.entity) {
          const m = res.entity as MenuItem;
          setData((prev) => ({
            ...prev,
            menus: m.archived ? prev.menus.filter((x) => x.id !== m.id) : [...prev.menus.filter((x) => x.id !== m.id), m],
            archive: m.archived ? [...prev.archive.filter((x) => x.id !== m.id), m] : prev.archive.filter((x) => x.id !== m.id),
            revisions: [rev, ...prev.revisions],
          }));
        } else if (res.entity) {
          const g = res.entity as Guideline;
          setData((prev) => ({
            ...prev,
            guidelines: sortGuidelines([...prev.guidelines.filter((x) => x.id !== g.id), g]),
            revisions: [rev, ...prev.revisions],
          }));
        } else {
          setData((prev) => ({ ...prev, revisions: [rev, ...prev.revisions] }));
        }
        if (res.bonus?.granted) {
          showToast("버전을 복구했어요! 🔴 수정 보너스! 몬스터볼 +1");
        }
        return { ok: true };
      }

      const target = data.revisions.find((r) => r.id === revisionId);
      if (!target) return { ok: false, error: "해당 역사를 찾을 수 없습니다." };
      const auditSummary = `${target.authorName}님의 ${target.createdAt} 버전으로 복구`;
      if (target.entityType === "guideline" && target.entityId === "order") {
        const snapshot = target.snapshot as Guideline[];
        if (!Array.isArray(snapshot)) return { ok: false, error: "복원할 스냅샷이 없습니다." };
        const restored = sortGuidelines(snapshot.map((g, i) => ({ ...g, sortOrder: i + 1 })));
        const rev: Revision = {
          id: localId("rev"),
          entityType: "guideline",
          entityId: "order",
          entityTitle: "가이드라인 순서",
          action: "버전 복구",
          authorName: author,
          photoCount: 0,
          summary: auditSummary,
          snapshot: restored,
          createdAt: nowIso(),
        };
        dirtyRef.current = true;
        setData((prev) => ({
          ...prev,
          guidelines: sortGuidelines(
            restored.map((g) => {
              const existing = prev.guidelines.find((p) => p.id === g.id);
              return existing ? { ...existing, sortOrder: g.sortOrder } : g;
            }),
          ),
          revisions: [rev, ...prev.revisions],
        }));
        return { ok: true };
      }

      const snapshot = target.snapshot as MenuItem | Guideline;
      if (!snapshot || !("id" in snapshot)) return { ok: false, error: "복원할 스냅샷이 없습니다." };
      const restoredAt = nowIso();
      const rev: Revision = {
        id: localId("rev"),
        entityType: target.entityType,
        entityId: target.entityId,
        entityTitle: target.entityTitle,
        action: "버전 복구",
        authorName: author,
        photoCount: 0,
        summary: auditSummary,
        snapshot: { ...snapshot, updatedAt: restoredAt },
        createdAt: restoredAt,
      };
      dirtyRef.current = true;
      setData((prev) => {
        if (target.entityType === "menu") {
          const m = { ...(snapshot as MenuItem), authorName: author, updatedAt: restoredAt };
          return {
            ...prev,
            menus: m.archived ? prev.menus.filter((x) => x.id !== m.id) : [...prev.menus.filter((x) => x.id !== m.id), m],
            archive: m.archived ? [...prev.archive.filter((x) => x.id !== m.id), m] : prev.archive.filter((x) => x.id !== m.id),
            revisions: [rev, ...prev.revisions],
          };
        }
        const g = { ...(snapshot as Guideline), authorName: author, updatedAt: restoredAt };
        return {
          ...prev,
          guidelines: sortGuidelines([...prev.guidelines.filter((x) => x.id !== g.id), g]),
          revisions: [rev, ...prev.revisions],
        };
      });
      return { ok: true };
    },
    [data.mode, data.revisions, postWiki, showToast],
  );

  // ── 이미지 업로드 ────────────────────────────────────────────────────────
  const uploadImage = useCallback(
    async (file: File, folder = "steps"): Promise<string | null> => {
      try {
        if (data.mode === "supabase") {
          const compressed = await compressImage(file, 1280, 0.82);
          const form = new FormData();
          form.append("file", compressed);
          form.append("folder", folder);
          const res = await fetch("/api/upload", { method: "POST", body: form, credentials: "same-origin" });
          const json = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
          if (!res.ok || !json.ok || !json.url) {
            if (res.status === 401) setEditUnlocked(false);
            showToast(json.error || "사진 업로드에 실패했어요.", "error");
            return null;
          }
          return json.url;
        }
        // 로컬 폴백: 압축한 이미지를 data URL 로 저장
        return await fileToDataUrl(file, 900, 0.72);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "사진 업로드에 실패했어요.", "error");
        return null;
      }
    },
    [data.mode, showToast],
  );

  const revisionCountFor = useCallback(
    (type: "menu" | "guideline", id: string) =>
      data.revisions.filter((r) => r.entityType === type && r.entityId === id).length,
    [data.revisions],
  );

  // 재료 지도 등 다른 화면에서 서버에 남긴 revision 을 즉시 기여자 집계에 반영한다.
  const addRevision = useCallback((rev: Revision) => {
    dirtyRef.current = true;
    setData((prev) => {
      if (prev.revisions.some((r) => r.id === rev.id)) return prev;
      return { ...prev, revisions: [rev, ...prev.revisions] };
    });
  }, []);

  const value = useMemo<WikiContextValue>(
    () => ({
      data,
      hydrated,
      editUnlocked,
      authorName,
      pinVerified,
      toast,
      showToast,
      login,
      lock,
      setAuthorName,
      saveMenu,
      saveGuideline,
      deleteGuideline,
      reorderGuidelines,
      restoreRevision,
      uploadImage,
      revisionCountFor,
      addRevision,
    }),
    [
      data,
      hydrated,
      editUnlocked,
      authorName,
      pinVerified,
      toast,
      showToast,
      login,
      lock,
      setAuthorName,
      saveMenu,
      saveGuideline,
      deleteGuideline,
      reorderGuidelines,
      restoreRevision,
      uploadImage,
      revisionCountFor,
      addRevision,
    ],
  );

  return <WikiContext.Provider value={value}>{children}</WikiContext.Provider>;
}

export function useWiki(): WikiContextValue {
  const ctx = useContext(WikiContext);
  if (!ctx) throw new Error("useWiki must be used inside <WikiProvider>");
  return ctx;
}
