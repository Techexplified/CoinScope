import type { CoinAnalysis } from "./openrouter";

export type PendingCoinReport = {
  analysis: CoinAnalysis;
  frontImageUri?: string | null;
  backImageUri?: string | null;
  frontBase64?: string | null;
  backBase64?: string | null;
  frontMimeType?: string | null;
  backMimeType?: string | null;
};

let pendingCoinReport: PendingCoinReport | null = null;

export function setPendingCoinReport(report: PendingCoinReport) {
  pendingCoinReport = report;
}

export function consumePendingCoinReport(): PendingCoinReport | null {
  const report = pendingCoinReport;
  pendingCoinReport = null;
  return report;
}
