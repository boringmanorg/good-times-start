import { describe, expect, it } from "vitest";
import { DOOR_LIST, doorOf, doorPathFor, homeFor, signInPath, wrongDoorMessage } from "./login-doors";

describe("Restaurant POS is the only sign-in", () => {
  it("has one door at /restaurantpos", () => {
    expect(DOOR_LIST.map((d) => d.product)).toEqual(["restaurant_pos"]);
    expect(doorPathFor("hostel_pos")).toBe("/restaurantpos");
    expect(doorOf("nonsense")).toBe("restaurant_pos");
    expect(signInPath()).toBe("/restaurantpos");
  });
  it("opens each app on its own home", () => {
    expect(homeFor("restaurant_pos", "pos")).toBe("/tables");
    expect(homeFor("restaurant_pos", "waiter")).toBe("/waiter");
    expect(homeFor("restaurant_pos", "manager")).toBe("/dashboard");
  });
  it("refuses logins that belong only to models with no app", () => {
    expect(wrongDoorMessage("restaurant_pos", ["restaurant_pos"])).toBeNull();
    expect(wrongDoorMessage("restaurant_pos", [])).toBeNull();
    expect(wrongDoorMessage("restaurant_pos", ["hostel_pos"])).toMatch(/no app/);
    expect(wrongDoorMessage("restaurant_pos", ["hostel_pos", "restaurant_pos"])).toBeNull();
  });
});
