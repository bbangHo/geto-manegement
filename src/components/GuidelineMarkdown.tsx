import type { ReactNode } from "react";

function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${i}`} className="font-bold text-ink-900">
          {p.slice(2, -2)}
        </strong>
      );
    }
    return <span key={`${keyPrefix}-t-${i}`}>{p}</span>;
  });
}

/** 가이드라인 본문 렌더러: ## 제목 / - 목록 / 1. 번호 / > 강조(콜아웃) / **굵게** 지원 */
export function GuidelineMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h3 key={`h-${key++}`} className="mt-6 mb-2 flex items-center gap-2 text-base font-extrabold text-ink-900 first:mt-0">
          <span className="h-4 w-1 rounded-full bg-brand-500" aria-hidden />
          {inline(line.slice(3), `h${key}`)}
        </h3>,
      );
      i++;
      continue;
    }
    if (line.startsWith("> ")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quote.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <div key={`q-${key++}`} className="my-3 rounded-2xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-sm leading-relaxed text-ink-700">
          {inline(quote.join(" "), `q${key}`)}
        </div>,
      );
      continue;
    }
    if (line.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("- ")) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul key={`ul-${key++}`} className="my-2 space-y-1.5">
          {items.map((it, idx) => (
            <li key={idx} className="flex gap-2 text-sm leading-relaxed text-ink-700">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" aria-hidden />
              <span>{inline(it, `ul${key}-${idx}`)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^(\d+)\.\s+(.*)$/);
        if (m) items.push({ num: m[1], text: m[2] });
        i++;
      }
      blocks.push(
        <ol key={`ol-${key++}`} className="my-2 space-y-2">
          {items.map((it, idx) => (
            <li key={idx} className="flex gap-2.5 text-sm leading-relaxed text-ink-700">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[11px] font-bold text-white">
                {it.num}
              </span>
              <span className="pt-0.5">{inline(it.text, `ol${key}-${idx}`)}</span>
            </li>
          ))}
        </ol>,
      );
      continue;
    }
    // 일반 문단 (연속 줄 묶음)
    const para: string[] = [line];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (!next || next.startsWith("## ") || next.startsWith("> ") || next.startsWith("- ") || /^\d+\.\s/.test(next)) break;
      para.push(next);
      i++;
    }
    blocks.push(
      <p key={`p-${key++}`} className="my-2 text-sm leading-relaxed text-ink-700">
        {para.map((p, idx) => (
          <span key={idx}>
            {idx > 0 && <br />}
            {inline(p, `p${key}-${idx}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="guideline-md">{blocks}</div>;
}
