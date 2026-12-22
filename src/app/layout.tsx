import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AnalyticsTracker } from "@/components/AnalyticsTracker";
import { AppShell } from "@/components/AppShell";
import { PokemonPresenceProvider } from "@/components/PokemonPresence";
import { WikiProvider } from "@/components/WikiProvider";
import { getInitialWikiData } from "@/lib/serverData";

export const metadata: Metadata = {
  title: {
    default: "게토(GETO) 피시방 매니지먼트 — 알바 가이드 & 레시피 위키",
    template: "%s · 게토(GETO) 피시방 위키",
  },
  description:
    "게토(GETO) 피시방 알바생을 위한 모바일 위키 — 156개 메뉴 레시피, 단계별 사진, 업무 가이드라인, 기여자 명예의 전당.",
  applicationName: "게토(GETO) 피시방 위키",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "게토 피시방 위키" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#F97316",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const initialData = await getInitialWikiData();
  return (
    <html lang="ko">
      <body>
        <WikiProvider initialData={initialData}>
          <AnalyticsTracker />
          <PokemonPresenceProvider>
            <AppShell>{children}</AppShell>
          </PokemonPresenceProvider>
        </WikiProvider>
      </body>
    </html>
  );
}
