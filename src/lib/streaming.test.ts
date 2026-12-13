import { describe, expect, it } from "vitest";
import { getMovie, validateMovie } from "./movies";
import { providerLink, providers } from "./streaming";

const title = "Días / 影 ?next=https://example.org&rank=2#private";
const manual = validateMovie({ id: "custom-906005e8-5531-41d5-a6ca-b72a7a10362c", title })!;

describe("streaming links", () => {
  it("opens known film identifiers without sending private metadata", () => {
    expect(providerLink(getMovie("arrival")!, "netflix")).toEqual({
      kind: "title", direct: true, url: "https://www.netflix.com/title/80117799",
    });
    expect(providerLink(getMovie("arrival")!, "mubi").url).toBe("https://mubi.com/films/133187");
    expect(providerLink(getMovie("interstellar")!, "prime").url)
      .toBe("https://www.primevideo.com/detail/B00TU9UFTS");
    expect(providerLink(getMovie("the-grand-budapest-hotel")!, "disney").url)
      .toBe("https://www.disneyplus.com/browse/entity-6a6e4a89-b567-47af-9943-1b5230a2d6cd");
  });

  it("uses an official HTTPS origin and correctly labels search and home links", () => {
    const hosts = {
      netflix: "www.netflix.com", prime: "www.primevideo.com", disney: "www.disneyplus.com",
      apple: "tv.apple.com", hulu: "www.hulu.com", max: "www.hbomax.com",
      paramount: "www.paramountplus.com", tubi: "tubitv.com", mubi: "mubi.com",
    };
    expect(new Set(providers.map((p) => p.id)).size).toBe(Object.keys(hosts).length);
    for (const { id, newReleasesUrl } of providers) {
      const link = providerLink(manual, id);
      const url = new URL(link.url);
      expect(url.origin).toBe("https://" + hosts[id]);
      if (newReleasesUrl) expect(new URL(newReleasesUrl).origin).toBe(url.origin);
      expect(link.direct).toBe(false);
      expect(link.url).not.toContain(manual.id);
      expect(url.hash).toBe("");
      expect(url.searchParams.has("rank")).toBe(false);
      if (["disney", "hulu", "max", "paramount"].includes(id)) {
        expect(link.kind).toBe("open");
        expect(url.search).toBe("");
        expect(link.url).not.toContain(encodeURIComponent(title));
      } else {
        expect(link.kind).toBe("search");
        expect(link.url).toContain(encodeURIComponent(title));
      }
    }
  });

  it("encodes lone surrogates and avoids path traversal for dot-only search terms", () => {
    expect(providerLink({ ...manual, title: "A\uD900" }, "netflix").url).toContain("A%EF%BF%BD");
    expect(providerLink({ ...manual, title: ".." }, "tubi").kind).toBe("open");
  });
});
