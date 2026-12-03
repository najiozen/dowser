import { describe, expect, it } from "vitest";
import { freeSlot, novncUrl } from "./slots";

describe("hesap yuvaları", () => {
  it("ilk boş yuvayı bulur", () => {
    expect(freeSlot([0, 1])).toBe(2);
    expect(freeSlot([1, null, 0, 3])).toBe(2);
    expect(freeSlot(Array.from({ length: 20 }, (_, i) => i))).toBeNull();
  });
  it("noVNC adresini yuvanın portuyla kurar", () => {
    expect(novncUrl(0, "")).toBe("http://localhost:6080/vnc.html?autoconnect=1&resize=scale");
    expect(novncUrl(3, "https://bot.example.com/vnc/{slot}/vnc.html?port={port}")).toBe("https://bot.example.com/vnc/3/vnc.html?port=6083");
  });
});
