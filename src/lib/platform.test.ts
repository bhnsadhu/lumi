import { expect, it, vi } from "vitest";
import { exportLibraryFile, isShareCancellation } from "./platform";

const mocks = vi.hoisted(() => ({
  share: vi.fn(),
  writeFile: vi.fn().mockResolvedValue({ uri: "file:///cache/lumi-library.json" }),
  deleteFile: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock("@capacitor/share", () => ({ Share: { share: mocks.share } }));
vi.mock("@capacitor/filesystem", () => ({
  Filesystem: { writeFile: mocks.writeFile, deleteFile: mocks.deleteFile },
  Directory: { Cache: "cache" }, Encoding: { UTF8: "utf8" },
}));

it("recognizes a dismissed iPhone share sheet and still cleans the temporary backup", async () => {
  const dismissal = new Error("Share canceled");
  mocks.share.mockRejectedValueOnce(dismissal);
  await expect(exportLibraryFile("{}")).rejects.toBe(dismissal);
  expect(isShareCancellation(dismissal)).toBe(true);
  expect(mocks.deleteFile).toHaveBeenCalledWith({ path: "lumi-library.json", directory: "cache" });
});

it("distinguishes canceled web sharing from actual errors", () => {
  expect(isShareCancellation(new DOMException("Dismissed", "AbortError"))).toBe(true);
  expect(isShareCancellation(new Error("Error sharing item"))).toBe(false);
  expect(isShareCancellation(new DOMException("Access denied", "NotAllowedError"))).toBe(false);
  expect(isShareCancellation(null)).toBe(false);
});
