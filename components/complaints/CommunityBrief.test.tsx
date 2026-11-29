// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { NewComplaintInput } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { PreferencesProvider } from "@/components/layout/preferences-provider";
import { CommunityBrief } from "./CommunityBrief";

function makeInput(index: number, category: NewComplaintInput["category"] = "garbage"): NewComplaintInput {
  return {
    category,
    title: `Neighbourhood concern ${index}`,
    description: `A reported issue at landmark ${index}.`,
    language: "en",
    location: {
      latitude: 12.9716 + index * 0.01,
      longitude: 77.5946,
      landmark: `Landmark ${index}`,
    },
    confirmed: true,
  };
}

function setup() {
  return render(<PreferencesProvider><CommunityBrief /></PreferencesProvider>);
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CommunityBrief", () => {
  it("shows a true empty state without fabricated reports", async () => {
    setup();
    expect(await screen.findByText("No reports yet. Be the first voice in your neighbourhood.")).toBeTruthy();
    expect(screen.queryAllByRole("article", { name: /Neighbourhood concern/ })).toHaveLength(0);
    expect(document.querySelector(".brief-stat strong")?.textContent).toBe("0");
  });

  it("renders only the store's top five problems and its verification statistics", async () => {
    const leading = complaintStore.create(makeInput(0, "streetlight"));
    const merged = complaintStore.create({
      ...makeInput(0, "streetlight"),
      title: "The streetlight is dark",
      description: "The lamp at Landmark 0 is out.",
    });
    const awaiting = complaintStore.create(makeInput(1, "water"));
    complaintStore.claimFixed(awaiting.id);
    const fixed = complaintStore.create(makeInput(2, "garbage"));
    complaintStore.claimFixed(fixed.id);
    complaintStore.castVote(fixed.id, "neighbour-1", "yes");
    complaintStore.castVote(fixed.id, "neighbour-2", "yes");
    complaintStore.castVote(fixed.id, "neighbour-3", "yes");
    for (let index = 3; index < 7; index += 1) {
      complaintStore.create(makeInput(index, index % 2 === 0 ? "water" : "garbage"));
    }

    const expected = complaintStore.getWeeklyBriefData();
    expect(merged.id).toBe(leading.id);
    expect(expected.problems).toHaveLength(5);
    render(<PreferencesProvider><CommunityBrief /></PreferencesProvider>);

    expect(await screen.findByRole("heading", { name: "Most reported concerns" })).toBeTruthy();
    expect(document.querySelectorAll(".brief-report")).toHaveLength(5);
    expect(screen.getByRole("heading", { name: leading.title })).toBeTruthy();
    expect(screen.getByText("2 reports")).toBeTruthy();
    expect([...document.querySelectorAll(".brief-stat p")].some((label) => label.textContent === "Awaiting verification")).toBe(true);
    expect([...document.querySelectorAll(".brief-stat p")].filter((label) => label.textContent === "Verified fixed")).toHaveLength(1);
    expect(screen.getByText("Rounds completed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play weekly summary" })).toBeTruthy();
    const passedCard = [...document.querySelectorAll(".brief-stat")].find((card) => card.querySelector("p")?.textContent === "Passed");
    expect(passedCard?.querySelector("strong")?.textContent).toBe(String(expected.statistics.verificationPassedLast7Days));
  });
});
