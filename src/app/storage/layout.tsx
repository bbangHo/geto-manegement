import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "📍 재료 지도",
  description:
    "냉장고·선반·수납장·조리기 등 재료 저장 위치를 핀으로 표시해 둔 지도 — 재료를 검색하고 마지막 수정 일시·수정한 사람을 확인하세요.",
};

export default function StorageLayout({ children }: { children: React.ReactNode }) {
  return children;
}
