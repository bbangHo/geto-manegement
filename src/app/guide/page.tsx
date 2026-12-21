"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ContributorChips } from "@/components/ContributorChips";
import { GuidelineMarkdown } from "@/components/GuidelineMarkdown";
import { useWiki } from "@/components/WikiProvider";
import { contributorsFor } from "@/lib/contributors";
import { relativeTime } from "@/lib/format";
import type { Guideline } from "@/lib/types";
import { requestUnlock } from "@/lib/ui";

type FormState = {
  emoji: string;
  title: string;
  summary: string;
  content: string;
  image: string | null;
  imageCaption: string;
};

const EMPTY_FORM: FormState = { emoji: "📝", title: "", summary: "", content: "", image: null, imageCaption: "" };

function GuideInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const {
    data,
    editUnlocked,
    authorName,
    saveGuideline,
    deleteGuideline,
    reorderGuidelines,
    uploadImage,
    revisionCountFor,
  } = useWiki();
  const guidelines = data.guidelines;
  const tabParam = sp.get("tab");

  const [activeId, setActiveId] = useState<string>(tabParam || guidelines[0]?.id || "");
  const [editing, setEditing] = useState<null | "new" | "edit">(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [summaryNote, setSummaryNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyImage, setBusyImage] = useState(false);
  const [error, setError] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState("");
  const camRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tabParam && guidelines.some((g) => g.id === tabParam)) setActiveId(tabParam);
  }, [tabParam, guidelines]);

  useEffect(() => {
    if (!editUnlocked) setEditing(null);
  }, [editUnlocked]);

  const active = guidelines.find((g) => g.id === activeId) ?? guidelines[0];
  const activeIndex = active ? guidelines.findIndex((g) => g.id === active.id) : -1;
  const contribs = useMemo(
    () => (active ? contributorsFor("guideline", active.id, data.revisions) : []),
    [active, data.revisions],
  );
  const revCount = active ? revisionCountFor("guideline", active.id) : 0;

  const selectTab = (id: string) => {
    setActiveId(id);
    setEditing(null);
    router.replace(`/guide?tab=${encodeURIComponent(id)}`, { scroll: false });
  };

  const startEdit = () => {
    if (!active) return;
    setForm({
      emoji: active.emoji || "📝",
      title: active.title,
      summary: active.summary ?? "",
      content: active.content ?? "",
      image: active.image ?? null,
      imageCaption: active.imageCaption ?? "",
    });
    setSummaryNote("");
    setError("");
    setEditing("edit");
  };

  const startNew = () => {
    setForm({ ...EMPTY_FORM });
    setSummaryNote("");
    setError("");
    setEditing("new");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }));

  const onPickImage = async (file: File | null) => {
    if (!file) return;
    setBusyImage(true);
    const url = await uploadImage(file, "guides");
    setBusyImage(false);
    if (url) patch({ image: url });
  };

  const onSave = async () => {
    if (saving) return;
    const title = form.title.trim();
    if (!title) {
      setError("가이드라인 제목을 입력해 주세요.");
      return;
    }
    if (!form.content.trim()) {
      setError("내용을 입력해 주세요.");
      return;
    }
    setError("");
    setSaving(true);
    let ok = false;
    if (editing === "new") {
      const newId = `custom-${Date.now().toString(36)}`;
      const maxOrder = guidelines.reduce((m, g) => Math.max(m, g.sortOrder ?? 0), 0);
      const g: Guideline = {
        id: newId,
        emoji: form.emoji.trim() || "📝",
        title,
        sortOrder: maxOrder + 1,
        summary: form.summary.trim() || null,
        content: form.content,
        image: form.image || null,
        imageCaption: form.imageCaption.trim() || null,
        authorName: authorName || null,
      };
      ok = await saveGuideline(g, { isNew: true, summary: summaryNote.trim() || undefined });
      if (ok) {
        setActiveId(newId);
        router.replace(`/guide?tab=${encodeURIComponent(newId)}`, { scroll: false });
        setEditing(null);
      }
    } else if (editing === "edit" && active) {
      const g: Guideline = {
        ...active,
        emoji: form.emoji.trim() || "📝",
        title,
        summary: form.summary.trim() || null,
        content: form.content,
        image: form.image || null,
        imageCaption: form.imageCaption.trim() || null,
      };
      ok = await saveGuideline(g, { isNew: false, summary: summaryNote.trim() || undefined });
      if (ok) setEditing(null);
    }
    setSaving(false);
  };

  const onDelete = async () => {
    if (!active) return;
    if (!window.confirm(`'${active.title}' 탭을 삭제할까요?\n삭제한 탭은 편집 역사에서 되돌릴 수 있어요.`)) return;
    const idx = activeIndex;
    const ok = await deleteGuideline(active, "가이드라인 삭제");
    if (ok) {
      const next = guidelines[idx + 1] ?? guidelines[idx - 1] ?? null;
      setEditing(null);
      if (next) {
        setActiveId(next.id);
        router.replace(`/guide?tab=${encodeURIComponent(next.id)}`, { scroll: false });
      }
    }
  };

  const onMove = async (dir: -1 | 1) => {
    if (!active) return;
    const target = activeIndex + dir;
    if (target < 0 || target >= guidelines.length) return;
    const ordered = [...guidelines];
    [ordered[activeIndex], ordered[target]] = [ordered[target], ordered[activeIndex]];
    await reorderGuidelines(ordered, active.title);
  };

  const onSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    if (!editUnlocked) {
      requestUnlock();
      return;
    }
    const text = feedbackText.trim();
    if (!text) return;
    setSubmittingFeedback(true);
    setFeedbackNotice("");
    const now = new Date();
    const mm = now.getMonth() + 1;
    const dd = now.getDate();
    const who = authorName || "알바생";
    const placeholder = "- *(아직 등록된 건의가 없습니다. 첫 번째 의견을 남겨 주세요!)*";
    const baseContent = active.content.replace(placeholder, "").trimEnd();
    const nextContent = `${baseContent}\n- **[${who} · ${mm}/${dd}]** ${text}`.trim();
    const ok = await saveGuideline({ ...active, content: nextContent }, { isNew: false, summary: `기능 건의 추가: ${text.slice(0, 24)}` });
    if (ok) {
      setFeedbackText("");
      setFeedbackNotice("💡 의견이 바로 등록되었어요!");
    }
    setSubmittingFeedback(false);
  };

  const inputCls =
    "w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm font-semibold text-ink-900 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100 placeholder:font-normal placeholder:text-ink-400";

  return (
    <div>
      {/* 헤더 */}
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-ink-900">📋 일 전반 가이드라인</h1>
          <p className="mt-0.5 text-xs font-semibold text-ink-500">우선순위·주의사항·마감·재료·기준선·그릇·시럽·기기·FAQ</p>
        </div>
        {editUnlocked ? (
          <button type="button" onClick={startNew} className="shrink-0 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm active:scale-95">
            ＋ 새 가이드라인
          </button>
        ) : (
          <button type="button" onClick={() => requestUnlock()} className="shrink-0 rounded-xl bg-ink-900 px-3.5 py-2 text-xs font-bold text-white active:scale-95">
            🔒 편집
          </button>
        )}
      </div>

      {/* 탭 바 */}
      <div className="mb-3 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
        {guidelines.map((g) => {
          const isActive = g.id === active?.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => selectTab(g.id)}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-2xl px-3 py-2 text-left text-xs font-bold transition active:scale-95 ${
                isActive ? "bg-ink-900 text-white shadow-md" : "bg-white text-ink-600 ring-1 ring-ink-200"
              }`}
            >
              <span className="shrink-0 text-base" aria-hidden>
                {g.emoji}
              </span>
              <span className="truncate">{g.title}</span>
            </button>
          );
        })}
      </div>

      {/* 편집 폼 */}
      {editing ? (
        <section className="mt-2 space-y-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-emerald-200 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-ink-900">{editing === "new" ? "＋ 새 가이드라인 추가" : `✏️ '${active?.title}' 편집`}</h2>
            <span className="text-[11px] font-semibold text-emerald-600">작성자: {authorName || "닉네임 없음"}</span>
          </div>

          <div className="flex gap-2">
            <div className="w-20 shrink-0">
              <label className="mb-1 block text-xs font-bold text-ink-600">아이콘</label>
              <input value={form.emoji} onChange={(e) => patch({ emoji: e.target.value })} maxLength={4} className={`${inputCls} text-center text-xl`} placeholder="📝" />
            </div>
            <div className="min-w-0 flex-1">
              <label className="mb-1 block text-xs font-bold text-ink-600">탭 제목</label>
              <input value={form.title} onChange={(e) => patch({ title: e.target.value })} className={inputCls} placeholder="예: 주말 오픈 체크리스트" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink-600">한 줄 설명 (선택)</label>
            <input value={form.summary} onChange={(e) => patch({ summary: e.target.value })} className={inputCls} placeholder="탭 아래에 표시될 짧은 설명" />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink-600">내용</label>
            <textarea
              rows={14}
              value={form.content}
              onChange={(e) => patch({ content: e.target.value })}
              className={`${inputCls} font-medium`}
              placeholder={"## 소제목\n- 목록 아이템\n1. 번호 매기기\n> 강조하고 싶은 주의사항\n**굵게** 표시도 됩니다"}
            />
            <p className="mt-1.5 rounded-xl bg-ink-50 px-3 py-2 text-[11px] leading-relaxed text-ink-500">
              서식: <b>## 소제목</b> · <b>- 목록</b> · <b>1. 번호</b> · <b>&gt; 강조 박스</b> · <b>**굵게**</b>. 줄바꿈으로 문단을 나눠 주세요.
            </p>
          </div>

          <div className="rounded-2xl border border-ink-100 bg-ink-50/60 p-3">
            <label className="mb-1 block text-xs font-bold text-ink-600">대표 이미지 (선택)</label>
            <div className="mt-2 flex items-center gap-3">
              {form.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.image} alt="가이드라인 이미지 미리보기" className="h-24 w-24 shrink-0 rounded-xl bg-white object-contain ring-1 ring-ink-200" />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-dashed border-ink-300 bg-white text-2xl opacity-40">🖼</div>
              )}
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onPickImage(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                  <input ref={albumRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void onPickImage(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                  <button type="button" onClick={() => camRef.current?.click()} disabled={busyImage} className="rounded-xl bg-brand-50 px-3 py-2 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200 disabled:opacity-50">
                    {busyImage ? "업로드 중…" : "📷 촬영"}
                  </button>
                  <button type="button" onClick={() => albumRef.current?.click()} disabled={busyImage} className="rounded-xl bg-white px-3 py-2 text-[11px] font-bold text-ink-600 ring-1 ring-ink-200 disabled:opacity-50">
                    🖼 앨범
                  </button>
                  {form.image && (
                    <button type="button" onClick={() => patch({ image: null })} className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-600 ring-1 ring-rose-200">
                      제거
                    </button>
                  )}
                </div>
                <input value={form.imageCaption} onChange={(e) => patch({ imageCaption: e.target.value })} className={inputCls} placeholder="이미지 캡션 (선택)" />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink-600">수정 요약 (선택 — 역사에 표시돼요)</label>
            <input value={summaryNote} onChange={(e) => setSummaryNote(e.target.value)} className={inputCls} placeholder="예: 마감 체크리스트 추가" />
          </div>

          {error && <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200">{error}</p>}

          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(null)} className="flex-1 rounded-xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]">
              취소
            </button>
            <button type="button" onClick={onSave} disabled={saving || busyImage} className="flex-[2] rounded-xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-60">
              {saving ? "저장 중…" : editing === "new" ? "💾 새 탭 저장" : "💾 저장하기"}
            </button>
          </div>
        </section>
      ) : active ? (
        <article className="mt-2 overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-ink-100/60">
          <div className="border-b border-ink-100 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-2xl">{active.emoji}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-extrabold leading-tight tracking-tight text-ink-900">{active.title}</h2>
                {active.summary && <p className="mt-1 text-[13px] font-semibold text-ink-500">{active.summary}</p>}
              </div>
              {editUnlocked && (
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => onMove(-1)} disabled={activeIndex <= 0} className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-50 text-sm font-bold text-ink-600 ring-1 ring-ink-200 disabled:opacity-30" aria-label="탭 순서 위로">
                    ↑
                  </button>
                  <button type="button" onClick={() => onMove(1)} disabled={activeIndex >= guidelines.length - 1} className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-50 text-sm font-bold text-ink-600 ring-1 ring-ink-200 disabled:opacity-30" aria-label="탭 순서 아래로">
                    ↓
                  </button>
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <ContributorChips names={contribs} size="sm" label="기여" emptyText="📖 매장 기본 매뉴얼" />
              <div className="flex items-center gap-2">
                {active.updatedAt && <span className="text-[11px] font-semibold text-ink-400">{relativeTime(active.updatedAt)} 수정</span>}
                <Link href={`/history?entity=guideline:${active.id}`} className="rounded-full bg-ink-50 px-2.5 py-1 text-[11px] font-bold text-ink-500 ring-1 ring-ink-200">
                  🕘 역사 {revCount}
                </Link>
              </div>
            </div>

            {editUnlocked && (
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={startEdit} className="flex-1 rounded-xl bg-ink-900 px-3 py-2.5 text-xs font-bold text-white active:scale-[0.98]">
                  ✏️ 이 가이드라인 편집
                </button>
                <button type="button" onClick={onDelete} className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-600 ring-1 ring-rose-200 active:scale-[0.98]">
                  🗑 삭제
                </button>
              </div>
            )}
          </div>

          {active.image && (
            <div className="border-b border-ink-100 bg-brand-50/50 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={active.image} alt={active.imageCaption || active.title} className="mx-auto max-h-80 w-full rounded-2xl bg-white object-contain p-2 shadow-sm ring-1 ring-ink-100" />
              {active.imageCaption && <p className="mt-2 text-center text-xs font-semibold text-ink-500">{active.imageCaption}</p>}
            </div>
          )}

          <div className="p-4 sm:p-5">
            {active.id === "feature-requests" && (
              <form onSubmit={onSubmitFeedback} className="mb-5 rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 sm:p-4">
                <label htmlFor="feature-feedback-input" className="block text-xs font-extrabold text-ink-900">
                  💡 의견 바로 남기기
                </label>
                <p className="mt-0.5 text-[11px] font-medium text-ink-500">
                  새 가이드라인을 누를 필요 없이 여기에 적고 등록하면 아래 목록에 바로 올라가요.
                </p>
                <textarea
                  id="feature-feedback-input"
                  rows={2}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="예: 냉장고 핀에 유통기한 메모 칸도 있으면 좋겠어요"
                  className={`${inputCls} mt-2.5`}
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700">{feedbackNotice}</span>
                  <button
                    type="submit"
                    disabled={submittingFeedback || (editUnlocked && !feedbackText.trim())}
                    className="rounded-xl bg-brand-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-50"
                  >
                    {!editUnlocked ? "🔒 PIN 풀고 등록" : submittingFeedback ? "등록 중…" : "💡 건의 등록"}
                  </button>
                </div>
              </form>
            )}
            <GuidelineMarkdown content={active.content} />
          </div>
        </article>
      ) : (
        <div className="mt-2 rounded-3xl bg-white px-5 py-12 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-4xl" aria-hidden>
            📋
          </p>
          <p className="mt-3 text-sm font-extrabold text-ink-900">가이드라인 탭이 없어요</p>
          <p className="mt-1 text-xs text-ink-500">편집 잠금을 풀고 첫 가이드라인을 추가해 보세요.</p>
          {editUnlocked ? (
            <button type="button" onClick={startNew} className="mt-4 rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-bold text-white">
              ＋ 새 가이드라인
            </button>
          ) : (
            <button type="button" onClick={() => requestUnlock()} className="mt-4 rounded-xl bg-ink-900 px-4 py-2.5 text-xs font-bold text-white">
              🔒 PIN 풀고 추가하기
            </button>
          )}
        </div>
      )}

      <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-400">
        {editUnlocked
          ? "편집 모드: 탭 추가·수정·삭제·순서 변경이 가능해요. 모든 변경은 역사에 남습니다."
          : "가이드라인 탭은 🔒 편집 잠금을 풀면 추가·수정·순서 변경·삭제할 수 있어요."}
      </p>
    </div>
  );
}

export default function GuidePage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ink-400">가이드를 불러오는 중…</div>}>
      <GuideInner />
    </Suspense>
  );
}
