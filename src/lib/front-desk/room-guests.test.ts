import { describe, expect, it } from "vitest";
import {
  fillFrom,
  guestAt,
  parseRoomGuests,
  phoneToKeep,
  roomCode,
  type RoomGuest,
} from "./room-guests";

const g = (over: Partial<RoomGuest> = {}): RoomGuest => ({
  room: "4A",
  booking: 7,
  guest: "Asha Rao",
  phone: "9876543210",
  leaves: "2030-01-03",
  state: "in",
  ...over,
});
describe("in-house guests on restaurant tables", () => {
  it("knows a room's table from any other", () => {
    expect(
      ["Room 4A", "Room 666", "room 10-b", "D1", "Hut 1", "Room", "Roof 4"].map(roomCode),
    ).toEqual(["4A", "666", "10B", null, null, null, null]);
    const rows = [g()];
    expect(guestAt(rows, { label: "Room 4A", section: "Rooms" }, "2030-01-03")?.guest).toBe(
      "Asha Rao",
    );
    expect(guestAt(rows, { label: "Room 4A", section: "Rooms" }, "2030-01-04")).toBeNull();
    expect(guestAt(rows, { label: "Room 4A", section: "Dine-in" }, "2030-01-02")).toBeNull();
    expect(guestAt(rows, { label: "Room 4B", section: "Rooms" }, "2030-01-02")).toBeNull();
  });
  it("fills a new bill and leaves a started one alone", () => {
    expect(fillFrom(g(), {}, false)).toEqual({ name: "Asha Rao", phone: "9876543210" });
    expect(fillFrom(g(), { name: "Yesterday's guest", phone: "9000000000" }, false)).toEqual({
      name: "Asha Rao",
      phone: "9876543210",
    });
    expect(
      fillFrom(g({ phone: null }), { name: "Yesterday's guest", phone: "9000000000" }, false),
    ).toEqual({ name: "Asha Rao" });
    expect(fillFrom(g({ phone: null }), { name: "asha rao", phone: "9000000001" }, false)).toEqual({
      name: "Asha Rao",
      phone: "9000000001",
    });
    expect(fillFrom(g(), { name: "A visitor" }, true)).toBeNull();
    expect(fillFrom(g(), { name: "Asha Rao" }, true)).toEqual({
      name: "Asha Rao",
      phone: "9876543210",
    });
    expect(fillFrom(g(), {}, true)).toEqual({ name: "Asha Rao", phone: "9876543210" });
    expect(fillFrom(null, {}, false)).toBeNull();
  });
  it("keeps a typed mobile only for that very guest", () => {
    const none = g({ phone: null });
    expect(phoneToKeep(none, { name: "Asha Rao", phone: "+91 90000 00001" })).toBe("9000000001");
    expect(phoneToKeep(none, { name: "A visitor", phone: "9000000001" })).toBeNull();
    expect(phoneToKeep(none, { name: "Asha Rao", phone: "12345" })).toBeNull();
    expect(phoneToKeep(g(), { name: "Asha Rao", phone: "9876543210" })).toBeNull();
  });
  it("reads the cloud's answer and nothing else", () => {
    expect(
      parseRoomGuests([
        { room: "1", booking: 3, guest: " Ben ", phone: null, leaves: "2030-01-03", state: "in" },
        {},
        null,
      ]),
    ).toHaveLength(1);
    expect(parseRoomGuests("x")).toEqual([]);
  });
});
