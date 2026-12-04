import { describe, expect, it } from "vitest";
import { approvalStamp } from "./pin-gate";

describe("approvalStamp", () => {
  it("adds nothing when no discount or kitchen cancellation was approved", () => {
    expect(approvalStamp()).toEqual({});
  });
});
