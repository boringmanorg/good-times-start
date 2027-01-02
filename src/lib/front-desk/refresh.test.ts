import { describe, expect, it } from "vitest";
import { refreshSays } from "./refresh";

const at = "2030-01-01T16:22:00Z"; // 9:52 pm in India
describe("what Refresh says", () => {
  it("never claims more than was read", () => {
    expect(refreshSays({ live: "done", full: "started" }, at).text).toMatch(
      /up to date\. Reading everything/,
    );
    expect(refreshSays({ live: "off", full: "started" }, at).text).not.toMatch(/up to date/);
    expect(refreshSays({ live: "off", full: "off" }, at)).toMatchObject({ tone: "info" });
    expect(refreshSays({ live: "off", full: "off" }, at).text).toMatch(/isn't connected.*9:52/);
    expect(refreshSays({ live: "done", full: "off" }, at).text).toMatch(/next full update/);
    expect(refreshSays({ live: "failed", full: "off" }, at).tone).toBe("error");
    expect(refreshSays({ live: "done", full: "failed" }, at).tone).toBe("error");
    expect(refreshSays(null, "").text).toBe("The PMS couldn't be reached. Try again.");
  });
});
