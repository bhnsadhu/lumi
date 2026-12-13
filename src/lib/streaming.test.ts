import { afterEach, describe, expect, it } from "vitest";
import { getMovie, validateMovie } from "./movies";
import { clearTitleIds, providerLink, providers, rememberTitleIds } from "./streaming";

const title = "Días / 影 ?next=https://example.org&rank=2#private";
const manual = validateMovie({ id: "custom-906005e8-5531-41d5-a6ca-b72a7a10362c", title })!;
const online = validateMovie({ id: "wd-Q987654", title })!;

afterEach(clearTitleIds);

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

  it("uses a single matching ID on each of the seven allowlisted title destinations", () => {
    const uuid = "6a6e4a89-b567-47af-9943-1b5230a2d6cd";
    const ids: Record<string, string> = {
      P1874: "80117799", P8055: "B00TU9UFTS", P13902: "entity-" + uuid,
      P9586: "umc.cmc.20sgkdxqbvucopzt913joa0gr", P6466: uuid, P7760: "100039582", P7299: "92",
    };
    rememberTitleIds(online.id, (key) => [ids[key], ids[key]]);
    const expected = {
      netflix: "https://www.netflix.com/title/80117799", prime: "https://www.primevideo.com/detail/B00TU9UFTS",
      disney: "https://www.disneyplus.com/browse/entity-" + uuid, hulu: "https://www.hulu.com/movie/" + uuid,
      apple: "https://tv.apple.com/movie/" + ids.P9586, tubi: "https://tubitv.com/movies/100039582",
      mubi: "https://mubi.com/films/92",
    };
    for (const { id } of providers) {
      const result = providerLink(online, id);
      if (id === "max" || id === "paramount") expect(result.kind).toBe("open");
      else expect(result).toEqual({ kind: "title", direct: true, url: expected[id] });
    }
    for (const suffix of ["/../", "?other", "#", "\n", " ", "%3f"]) {
      rememberTitleIds(online.id, (key) => [ids[key] + suffix]);
      expect(providers.some(({ id }) => providerLink(online, id).direct)).toBe(false);
    }
  });

  it("drops stale, conflicting or malformed values without overriding bundled choices", () => {
    const netflix = (values: unknown[]) => (key: string) => key === "P1874" ? values : [];
    for (const values of [[], ["12345678", "12345679"], ["12345678", "/"], [12345678], ["01234567"],
      ["https://www.netflix.com/title/12345678"], ["123456789"], [".."], ["1234567"]]) {
      rememberTitleIds(online.id, netflix(["12345678"]));
      rememberTitleIds(online.id, netflix(values));
      expect(providerLink(online, "netflix").kind).toBe("search");
    }
    const known = validateMovie({ id: "wd-Q136410908", title: "Known" })!;
    for (const id of [known.id, manual.id, "arrival", "wd-Q001", "wd-Q99/"]) {
      rememberTitleIds(id, netflix(["12345678"]));
      expect(providerLink({ ...online, id }, "netflix").url).not.toContain("12345678");
    }
  });

  it("evicts old catalog IDs when memory is full", () => {
    for (let i = 1; i <= 1001; i++) {
      rememberTitleIds("wd-Q" + i, (key) => key === "P7299" ? ["92"] : []);
    }
    expect(providerLink({ ...online, id: "wd-Q1" }, "mubi").kind).toBe("search");
    expect(providerLink({ ...online, id: "wd-Q1001" }, "mubi").kind).toBe("title");
  });
});
