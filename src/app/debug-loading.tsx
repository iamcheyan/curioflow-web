import { pickLocale, type SystemLanguage } from "@/app/i18n";

export function DebugLoading({ locale }: { locale: SystemLanguage }) {
  return (
    <div className="debugView">
      <h1>Debug</h1>
      <p className="debugLoadingStatus" role="status">
        <span className="taskMonitorLoadingSpinner" aria-hidden="true" />
        {pickLocale(locale, {
          en: "Loading debug tools…",
          "zh-Hans": "正在加载调试工具…",
          "zh-Hant": "正在載入除錯工具…",
          ja: "デバッグツールを読み込み中…",
          ko: "디버그 도구를 불러오는 중…"
        })}
      </p>
    </div>
  );
}
