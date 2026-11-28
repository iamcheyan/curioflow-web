"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useNavigationState } from "@/app/navigation-state";
import { useVisiblePolling } from "@/app/use-visible-polling";
import { hasCompletedWork, type WorkRevision } from "@/app/background-refresh";
import { workspaceLocation } from "@/app/workspace-location";

export function WorkspaceBackgroundRefresh({ initialRevision }: {
  initialRevision: WorkRevision | null;
}) {
  const router = useRouter();
  const { pending } = useNavigationState();
  const params = workspaceLocation(usePathname(), useSearchParams().toString());
  const isReader = Boolean(params.item);
  const [pollQuickly, setPollQuickly] = useState(!initialRevision || initialRevision.activeJobIds.length > 0);
  const latestRevision = useRef(initialRevision);
  useEffect(() => {
    latestRevision.current = initialRevision;
    setPollQuickly(!initialRevision || initialRevision.activeJobIds.length > 0);
  }, [initialRevision]);

  const poll = useCallback(async (signal: AbortSignal) => {
    const response = await fetch("/api/workspace/status", { signal, cache: "no-store" });
    if (response.status === 401) {
      if (!signal.aborted) router.refresh();
      return;
    }
    if (!response.ok) return;
    const { activeJobIds, completedWorkVersion } = await response.json() as WorkRevision;
    if (signal.aborted) return;
    const next = { activeJobIds, completedWorkVersion };
    const previous = latestRevision.current;
    latestRevision.current = next;
    setPollQuickly(activeJobIds.length > 0);
    // The reader polls its own article.
    if (previous && !isReader && hasCompletedWork(previous, next)) router.refresh();
  }, [router, isReader]);
  useVisiblePolling(poll, pollQuickly ? 4000 : 15000, !pending);

  return null;
}
