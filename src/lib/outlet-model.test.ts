import { describe, expect, it } from "vitest";
import { OUTLET_MODELS, isOutletModel, modelProfile, normaliseModel, storedModel } from "./outlet-model";

describe("outlet models", () => {
  it("has the owner's eight models, each once", () => {
    expect(OUTLET_MODELS.map((m) => m.id)).toEqual(["restaurant", "cafe", "cloud_kitchen", "bar", "hotel_restaurant", "hotel_cafe", "hostel_restaurant", "hostel_cafe"]);
  });
  it("reads old and unknown values safely", () => {
    expect(normaliseModel("fine_dine")).toBe("restaurant");
    expect(normaliseModel("hotel")).toBe("hotel_restaurant");
    expect(normaliseModel(undefined)).toBe("restaurant");
    expect(normaliseModel("<script>")).toBe("restaurant");
    expect(storedModel("hotel")).toBeNull();
    expect(isOutletModel("bar")).toBe(true);
  });
  it("gives each model its own way of working", () => {
    expect(modelProfile("cloud_kitchen")).toMatchObject({ dineIn: false, startsOn: "counter", rooms: false });
    expect(modelProfile("cafe")).toMatchObject({ dineIn: true, startsOn: "counter" });
    expect(modelProfile("bar")).toMatchObject({ liquorVat: true, startsOn: "tables" });
    expect(modelProfile("hostel_restaurant")).toMatchObject({ rooms: true, roomWord: "Room or bed", startsOn: "tables" });
    expect(modelProfile("hotel_cafe")).toMatchObject({ rooms: true, roomWord: "Room", startsOn: "counter" });
    expect(OUTLET_MODELS.filter((m) => m.liquorVat).map((m) => m.id)).toEqual(["bar"]);
    expect(OUTLET_MODELS.filter((m) => !m.rooms).map((m) => m.id)).toEqual(["restaurant", "cafe", "cloud_kitchen", "bar"]);
  });
});
