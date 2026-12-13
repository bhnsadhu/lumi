import { Capacitor } from "@capacitor/core";

// Web Share uses AbortError. The iOS Share plugin rejects with this message
// when the sheet closes without an activity being selected.
export function isShareCancellation(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.message === "Share canceled");
}

export function canShareRankingLink(): boolean {
  return Capacitor.isNativePlatform() || typeof navigator.share === "function";
}

export async function shareRankingLink(url: string, title: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { Share } = await import("@capacitor/share");
    await Share.share({ url, title });
  } else {
    await navigator.share({ url, title });
  }
}

export async function exportLibraryFile(json: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"), import("@capacitor/share"),
    ]);
    const path = "lumi-library.json";
    const result = await Filesystem.writeFile({
      path, data: json, directory: Directory.Cache, encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ files: [result.uri], title: "Lumi" });
    } finally {
      await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
    }
    return;
  }

  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "lumi-library.json";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
