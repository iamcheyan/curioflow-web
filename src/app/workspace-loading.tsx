"use client";

import { usePathname } from "next/navigation";
import { ContentSkeleton } from "@/app/content-skeleton";
import { DebugLoading } from "@/app/debug-loading";
import { useNavigationState } from "@/app/navigation-state";

export default function WorkspaceLoading({ debug = false }: { debug?: boolean }) {
  const { locale } = useNavigationState();
  const pathname = usePathname();
  return (
    <div className="scrollArea">
      {debug ? <DebugLoading locale={locale} /> : <ContentSkeleton locale={locale} reader={pathname.startsWith("/item/")} />}
    </div>
  );
}
