// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { complaintStore } from "@/lib/storage";
import type { NewComplaintInput } from "@/types/complaint";
import { ComplaintDetail } from "./ComplaintDetail";

const COMPLAINTS_KEY = "mohalla-mic:complaints:v1";

function makeInput(overrides: Partial<NewComplaintInput> = {}): NewComplaintInput {
  return {
    category: "streetlight",
    title: "Streetlight out at Cedar Park",
    description: "The streetlight is not working beside Cedar Park.",
    language: "en",
    location: { latitude: 12.9716, longitude: 77.5946, landmark: "Cedar Park gate" },
    confirmed: true,
    ...overrides,
  };
}

async function chooseNeighbour(id: string, vote: "Yes, fixed" | "No, still an issue") {
  fireEvent.change(screen.getByLabelText("Choose a simulated neighbour"), { target: { value: id } });
  fireEvent.click(screen.getByRole("button", { name: vote }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("complaint detail merge and verification integration", () => {
  it("resolves merged report IDs to the canonical complaint and explains the merge", async () => {
    const canonical = complaintStore.create(makeInput());
    const merged = complaintStore.create(makeInput({
      title: "Cedar Park streetlight is dark",
      description: "The light near the Cedar Park gate has gone out.",
    }));
    const mergedId = merged.mergedComplaintIds[0];

    expect(merged.id).toBe(canonical.id);
    expect(merged.neighbourReportCount).toBe(2);
    expect(complaintStore.getById(mergedId)).toEqual(merged);
    render(<ComplaintDetail id={mergedId} />);

    expect(await screen.findByRole("heading", { name: canonical.title })).toBeTruthy();
    expect(screen.getByText("This report was merged into the canonical concern below.")).toBeTruthy();
    expect(screen.getByText("2 neighbour reports")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Merge history" })).toBeTruthy();
    expect(screen.getByText("Why merged:", { exact: false })).toBeTruthy();
    expect(screen.getByText("Cedar Park streetlight is dark was combined with this concern")).toBeTruthy();
  });

  it("records three distinct simulated votes, blocks duplicate voting, and persists a Yes-majority verification", async () => {
    const complaint = complaintStore.create(makeInput());
    render(<ComplaintDetail id={complaint.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Claim fixed" }));
    expect(await screen.findByText("0 of 3 simulated neighbours have voted.")).toBeTruthy();

    await chooseNeighbour("neighbour-1", "Yes, fixed");
    expect(await screen.findByText("1 of 3 simulated neighbours have voted.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Yes, fixed" }) as HTMLButtonElement).disabled).toBe(true);
    const duplicate = complaintStore.castVote(complaint.id, "neighbour-1", "no");
    expect(duplicate.added).toBe(false);
    expect(duplicate.round.votes).toHaveLength(1);

    await chooseNeighbour("neighbour-2", "Yes, fixed");
    await chooseNeighbour("neighbour-3", "No, still an issue");
    await waitFor(() => expect(complaintStore.getById(complaint.id)?.status).toBe("verified_fixed"));
    expect(screen.getByText("Verified fixed")).toBeTruthy();
    expect(complaintStore.getById(complaint.id)?.verificationRounds[0].votes).toHaveLength(3);

    cleanup();
    expect(complaintStore.getById(complaint.id)?.status).toBe("verified_fixed");
    const stored = JSON.parse(localStorage.getItem(COMPLAINTS_KEY) ?? "null");
    expect(stored.complaints[0].verificationRounds[0].votes).toHaveLength(3);
  });

  it("reopens after a No-majority vote and displays its reopen history", async () => {
    const complaint = complaintStore.create(makeInput({ category: "water", title: "Water leak at Cedar Park" }));
    render(<ComplaintDetail id={complaint.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Claim fixed" }));
    await chooseNeighbour("neighbour-1", "No, still an issue");
    await chooseNeighbour("neighbour-2", "No, still an issue");
    await chooseNeighbour("neighbour-3", "Yes, fixed");

    await waitFor(() => expect(complaintStore.getById(complaint.id)).toMatchObject({ status: "open", reopenCount: 1 }));
    expect(await screen.findByText(/This concern was reopened after verification did not confirm the fix/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Reopen history" })).toBeTruthy();
    expect(screen.getAllByText(/Neighbour verification failed: 1 of 3 votes were Yes; complaint reopened\./).length).toBeGreaterThan(0);
  });
});
