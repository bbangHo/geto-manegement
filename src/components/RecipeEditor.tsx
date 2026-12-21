"use client";

import { useMemo, useRef, useState } from "react";
import type { MenuItem, MenuStatus, RecipeStep } from "@/lib/types";
import { useWiki } from "./WikiProvider";

const STATUS_LABEL: Record<MenuStatus, string> = {
  full: "정식 레시피",
  packaged: "완제품 / 기본조리",
  needs: "레시피 작성 필요",
};

function cloneMenu(m: MenuItem): MenuItem {
  return {
    ...m,
    badges: [...(m.badges || [])],
    ingredients: [...(m.ingredients || [])],
    tips: [...(m.tips || [])],
    steps: (m.steps || []).map((s) => ({ ...s })),
  };
}

function PhotoControls({
  value,
  folder,
  onPick,
  onRemove,
  busy,
}: {
  value?: string | null;
  folder: string;
  onPick: (file: File | null) => void;
  onRemove: () => void;
  busy: boolean;
}) {
  const camRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    onPick(f);
    e.target.value = "";
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handle} />
      <input ref={albumRef} type="file" accept="image/*" className="hidden" onChange={handle} />
      <button
        type="button"
        onClick={() => camRef.current?.click()}
        disabled={busy}
        className="rounded-xl bg-brand-50 px-2.5 py-1.5 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200 active:scale-95 disabled:opacity-50"
      >
        {busy ? "업로드 중…" : value ? "📷 다시 촬영" : "📷 사진 추가 (촬영)"}
      </button>
      <button
        type="button"
        onClick={() => albumRef.current?.click()}
        disabled={busy}
        className="rounded-xl bg-ink-50 px-2.5 py-1.5 text-[11px] font-bold text-ink-600 ring-1 ring-ink-200 active:scale-95 disabled:opacity-50"
      >
        🖼 앨범에서 선택
      </button>
      {value && (
        <button
          type="button"
          onClick={onRemove}
          disabled={busy}
          className="rounded-xl bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 ring-1 ring-rose-200 active:scale-95 disabled:opacity-50"
        >
          제거
        </button>
      )}
      <span className="sr-only">{folder}</span>
    </div>
  );
}

export function RecipeEditor({ menu, onCancel, onSaved }: { menu: MenuItem; onCancel: () => void; onSaved: () => void }) {
  const { saveMenu, uploadImage, authorName, editUnlocked } = useWiki();
  const [draft, setDraft] = useState<MenuItem>(() => cloneMenu(menu));
  const [summaryNote, setSummaryNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  const originalPhotos = useMemo(() => {
    const s = new Set<string>();
    if (menu.thumb) s.add(menu.thumb);
    for (const st of menu.steps || []) if (st.photo) s.add(st.photo);
    return s;
  }, [menu]);

  const patch = (p: Partial<MenuItem>) => setDraft((d) => ({ ...d, ...p }));

  const patchStep = (id: string, p: Partial<RecipeStep>) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) }));

  const moveStep = (index: number, dir: -1 | 1) => {
    setDraft((d) => {
      const next = [...d.steps];
      const target = index + dir;
      if (target < 0 || target >= next.length) return d;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...d, steps: next };
    });
  };

  const addStep = () => {
    setDraft((d) => ({
      ...d,
      steps: [...d.steps, { id: `${d.id}-s${Date.now().toString(36)}`, text: "", photo: null, tip: null, timerSec: null }],
    }));
  };

  const removeStep = (id: string) => setDraft((d) => ({ ...d, steps: d.steps.filter((s) => s.id !== id) }));

  const handlePick = async (key: string, file: File | null, folder: string, apply: (url: string) => void) => {
    if (!file) return;
    setBusyKey(key);
    const url = await uploadImage(file, folder);
    setBusyKey(null);
    if (url) apply(url);
  };

  const onSave = async () => {
    if (saving) return;
    if (!editUnlocked || !authorName) {
      setError("편집 잠금이 풀려 있지 않거나 닉네임이 없어요. 상단 편집 버튼에서 PIN과 닉네임을 먼저 입력해 주세요.");
      return;
    }
    const cleanedSteps = draft.steps
      .filter((s) => s.text.trim() || s.photo)
      .map((s) => ({
        id: s.id,
        text: s.text.trim(),
        photo: s.photo || null,
        tip: s.tip?.trim() ? s.tip.trim() : null,
        timerSec: s.timerSec && s.timerSec > 0 ? Math.round(s.timerSec) : null,
      }));
    const updated: MenuItem = {
      ...draft,
      name: draft.name.trim(),
      summary: draft.summary.trim(),
      steps: cleanedSteps,
      ingredients: (draft.ingredients || []).map((x) => x.trim()).filter(Boolean),
      tips: (draft.tips || []).map((x) => x.trim()).filter(Boolean),
      badges: (draft.badges || []).map((x) => x.trim()).filter(Boolean),
      note: draft.note?.trim() ? draft.note.trim() : null,
      statusLabel: STATUS_LABEL[draft.status],
      thumb: draft.thumb || null,
    };
    if (!updated.name) {
      setError("메뉴 이름을 입력해 주세요.");
      return;
    }
    if (draft.status === "full" && updated.steps.length === 0) {
      setError("정식 레시피에는 1개 이상의 조리 단계가 필요해요. 단계를 추가하거나 상태를 '레시피 작성 필요'로 바꿔 주세요.");
      return;
    }

    let photoCount = 0;
    const newPhotos = new Set<string>();
    if (updated.thumb) newPhotos.add(updated.thumb);
    for (const s of updated.steps) if (s.photo) newPhotos.add(s.photo);
    for (const p of newPhotos) if (!originalPhotos.has(p)) photoCount += 1;

    setSaving(true);
    setError("");
    const ok = await saveMenu(updated, { summary: summaryNote.trim() || undefined, photoCount });
    setSaving(false);
    if (ok) onSaved();
  };

  const inputCls =
    "w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100 placeholder:text-ink-400";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <span className="text-lg" aria-hidden>
          ✏️
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-emerald-800">레시피 편집 중</p>
          <p className="text-[11px] font-semibold text-emerald-700/80">작성자: {authorName || "닉네임 없음"} · 저장하면 역사에 남아 언제든 되돌릴 수 있어요.</p>
        </div>
      </div>

      {/* 썸네일 */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <h3 className="text-sm font-extrabold text-ink-900">대표 사진 (썸네일)</h3>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-ink-100">
            {draft.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={draft.thumb} alt="썸네일 미리보기" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-2xl opacity-50">🍽️</div>
            )}
          </div>
          <PhotoControls
            value={draft.thumb}
            folder="menus"
            busy={busyKey === "thumb"}
            onPick={(f) => handlePick("thumb", f, "menus", (url) => patch({ thumb: url }))}
            onRemove={() => patch({ thumb: null })}
          />
        </div>
      </section>

      {/* 기본 정보 */}
      <section className="space-y-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">메뉴 이름</label>
          <input value={draft.name} onChange={(e) => patch({ name: e.target.value })} className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink-600">상태</label>
            <select
              value={draft.status}
              onChange={(e) => patch({ status: e.target.value as MenuStatus, statusLabel: STATUS_LABEL[e.target.value as MenuStatus] })}
              className={inputCls}
            >
              <option value="full">✅ 정식 레시피</option>
              <option value="packaged">📦 완제품 / 기본조리</option>
              <option value="needs">✏️ 레시피 작성 필요</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink-600">가격 (원)</label>
            <input
              type="number"
              value={draft.price ?? ""}
              onChange={(e) => patch({ price: e.target.value === "" ? null : Number(e.target.value) })}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">한 줄 요약</label>
          <textarea rows={2} value={draft.summary} onChange={(e) => patch({ summary: e.target.value })} className={inputCls} placeholder="예: 전자레인지 1분 → 튀김기 3분 → 가위질 후 1분" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">재료 (한 줄에 하나씩)</label>
          <textarea
            rows={4}
            value={(draft.ingredients || []).join("\n")}
            onChange={(e) => patch({ ingredients: e.target.value.split("\n") })}
            className={inputCls}
            placeholder={"냉동 닭강정\n닭강정 소스"}
          />
        </div>
        <label className="flex items-center gap-2.5 rounded-xl bg-brand-50/70 px-3 py-2.5">
          <input
            type="checkbox"
            checked={draft.cupGuide}
            onChange={(e) => patch({ cupGuide: e.target.checked })}
            className="h-4 w-4 accent-brand-500"
          />
          <span className="text-xs font-bold text-ink-700">🥤 신버전 투명컵 기준선(1·2·3) 안내를 이 레시피에 표시</span>
        </label>
      </section>

      {/* 단계 */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-ink-900">조리 단계 ({draft.steps.length})</h3>
          <span className="text-[11px] font-semibold text-ink-400">📷 사진은 터치해서 촬영·업로드</span>
        </div>
        <div className="mt-3 space-y-3">
          {draft.steps.map((s, idx) => (
            <div key={s.id} className="rounded-2xl border border-ink-200 bg-ink-50/50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white">{idx + 1}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => moveStep(idx, -1)} disabled={idx === 0} className="h-7 w-7 rounded-lg bg-white text-xs font-bold text-ink-600 ring-1 ring-ink-200 disabled:opacity-30" aria-label="단계 위로">
                    ↑
                  </button>
                  <button type="button" onClick={() => moveStep(idx, 1)} disabled={idx === draft.steps.length - 1} className="h-7 w-7 rounded-lg bg-white text-xs font-bold text-ink-600 ring-1 ring-ink-200 disabled:opacity-30" aria-label="단계 아래로">
                    ↓
                  </button>
                  <button type="button" onClick={() => removeStep(s.id)} className="h-7 rounded-lg bg-rose-50 px-2 text-[11px] font-bold text-rose-600 ring-1 ring-rose-200" aria-label="단계 삭제">
                    삭제
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                value={s.text}
                onChange={(e) => patchStep(s.id, { text: e.target.value })}
                placeholder="이 단계에서 할 일을 적어 주세요"
                className={inputCls}
              />
              <div className="mt-2 flex items-center gap-2">
                {s.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.photo} alt="단계 사진" className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-ink-200" />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-brand-300 bg-brand-50/50 px-1 text-center text-[9px] font-bold leading-tight text-brand-600">
                    <span className="text-base leading-none">📷</span>
                    사진 추가하기
                  </div>
                )}
                <PhotoControls
                  value={s.photo}
                  folder="steps"
                  busy={busyKey === `step-${s.id}`}
                  onPick={(f) => handlePick(`step-${s.id}`, f, "steps", (url) => patchStep(s.id, { photo: url }))}
                  onRemove={() => patchStep(s.id, { photo: null })}
                />
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={s.tip ?? ""}
                  onChange={(e) => patchStep(s.id, { tip: e.target.value })}
                  placeholder="팁 (선택) — 예: 넘치면 찬물 조금"
                  className={inputCls}
                />
                <div className="flex items-center gap-1.5">
                  <span className="shrink-0 text-[11px] font-bold text-ink-500">⏱ 타이머(초)</span>
                  <input
                    type="number"
                    min={0}
                    value={s.timerSec ?? ""}
                    onChange={(e) => patchStep(s.id, { timerSec: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="예: 180"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          ))}
          {draft.steps.length === 0 && (
            <div className="rounded-2xl border border-dashed border-ink-300 bg-white px-4 py-6 text-center text-xs text-ink-500">
              아직 단계가 없어요. 아래 <b>＋ 단계 추가</b>로 첫 단계를 만들어 주세요.
            </div>
          )}
        </div>
        <button type="button" onClick={addStep} className="mt-3 w-full rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/50 py-3 text-sm font-bold text-brand-700 transition active:scale-[0.99]">
          ＋ 단계 추가
        </button>
      </section>

      {/* 팁/비고/배지 */}
      <section className="space-y-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">팁 (한 줄에 하나씩)</label>
          <textarea rows={2} value={(draft.tips || []).join("\n")} onChange={(e) => patch({ tips: e.target.value.split("\n") })} className={inputCls} placeholder="예: 고기는 잘 익혀서 제공" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">비고 / 주의사항</label>
          <textarea rows={2} value={draft.note ?? ""} onChange={(e) => patch({ note: e.target.value })} className={inputCls} placeholder="예: 노션 기준, vFlat 구버전과 다름" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">배지 (쉼표로 구분)</label>
          <input
            value={(draft.badges || []).join(", ")}
            onChange={(e) => patch({ badges: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })}
            className={inputCls}
            placeholder="예: 통일 레시피, 신버전 기준선 확인 권장"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-ink-600">수정 요약 (선택 — 역사에 표시돼요)</label>
          <input value={summaryNote} onChange={(e) => setSummaryNote(e.target.value)} className={inputCls} placeholder="예: 단계 사진 추가, 계량 수정" />
        </div>
      </section>

      {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 ring-1 ring-rose-200">{error}</p>}

      <div className="sticky bottom-20 z-20 flex gap-2 rounded-2xl border border-ink-100 bg-white/95 p-2 shadow-float backdrop-blur md:bottom-4">
        <button
          type="button"
          onClick={() => {
            if (window.confirm("저장하지 않은 변경을 버릴까요?")) onCancel();
          }}
          className="flex-1 rounded-xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={saving || busyKey !== null}
          className="flex-[2] rounded-xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60"
        >
          {saving ? "저장 중…" : "💾 레시피 저장하기"}
        </button>
      </div>
    </div>
  );
}
