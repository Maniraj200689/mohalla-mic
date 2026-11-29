// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PreferencesProvider } from "../layout/preferences-provider";
import { ComplaintDetail } from "./ComplaintDetail";
import { VoiceReportIntegration } from "./VoiceReportIntegration";
import { createComplaintStore } from "../../lib/storage";
import { sampleComplaints } from "../../lib/sampleComplaints";
import type { Coordinates } from "../../types/complaint";
import type { LocationSelection } from "../map/LocationPickerMap";

vi.mock("../map/LocationPickerMap", () => ({
  LocationPickerMap: ({ onChange, onLocationChange }: {
    onChange: (coordinates: Coordinates) => void;
    onLocationChange?: (location: LocationSelection) => void;
  }) => {
    const coordinates = { latitude: 12.9716, longitude: 77.5946 };
    const select = (address: string, addressStatus: LocationSelection["addressStatus"]) => {
      onChange(coordinates);
      onLocationChange?.({ ...coordinates, address, addressStatus });
    };
    return <div>
      <button type="button" onClick={() => select("Fictional Demo Street Bus Stop", "demo")}>Choose test location</button>
      <button type="button" onClick={() => select("", "unavailable")}>Choose unmapped test point</button>
      <label>Readable address or nearby landmark
        <input onChange={(event) => onLocationChange?.({
          ...coordinates,
          address: event.target.value,
          addressStatus: event.target.value.trim() ? "manual" : "unavailable",
        })} />
      </label>
    </div>;
  },
}));

const COMPLAINTS_KEY = "mohalla-mic:complaints:v1";

function setup() {
  return render(<PreferencesProvider><VoiceReportIntegration /></PreferencesProvider>);
}

async function startWithDemoLocation() {
  await screen.findByRole("button", { name: "English" });
  await waitFor(() => expect((screen.getByRole("button", { name: "English" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Choose test location" }));
  await waitFor(() => expect((screen.getByRole("button", { name: "Continue with selected location" }) as HTMLButtonElement).disabled).toBe(false));
  expect(screen.getByRole("region", { name: "Choose a report location" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Continue with selected location" }));
  await screen.findByRole("heading", { name: "Speak or type your report" });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("report page integration", () => {
  it("requires an explicit fictional location and does not silently start a report", async () => {
    setup();

    const continueButton = await screen.findByRole("button", { name: "Continue with selected location" });
    expect(continueButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/Search for a real address/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Speak or type your report" })).toBeNull();
    expect(localStorage.getItem(COMPLAINTS_KEY)).toBeNull();
  });

  it("uses the saved language preference for the voice report and its fictional sample", async () => {
    setup();
    await screen.findByRole("button", { name: "English" });
    await waitFor(() => expect((screen.getByRole("button", { name: "Hindi" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Hindi" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Hindi" }).getAttribute("aria-pressed")).toBe("true"));
    await startWithDemoLocation();

    const description = screen.getByLabelText("Description") as HTMLTextAreaElement;
    expect(description.lang).toBe("hi");
    fireEvent.click(screen.getByRole("button", { name: "Use fictional sample" }));
    expect(description.value).toBe(sampleComplaints.hi);
    expect(description.lang).toBe("hi");
  });

  it("keeps typed fallback available, requires Yes to save, and persists a confirmed complaint after refresh", async () => {
    setup();
    await startWithDemoLocation();

    fireEvent.click(screen.getByRole("button", { name: "Start microphone" }));
    expect(screen.getByRole("alert").textContent).toMatch(/unavailable.*type/i);
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Garbage has piled up near the bus stop." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review report" }));
    await screen.findByRole("heading", { name: "Review your report" });

    expect(localStorage.getItem(COMPLAINTS_KEY)).toBeNull();
    expect(screen.getByText((_, element) => element?.tagName === "P" && (element.textContent?.startsWith("Selected address:") ?? false))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "No, edit report" }));
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("Garbage has piled up near the bus stop.");
    expect(localStorage.getItem(COMPLAINTS_KEY)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Review report" }));
    await screen.findByRole("heading", { name: "Review your report" });
    fireEvent.click(screen.getByRole("button", { name: "Yes, save report" }));
    const savedMessage = await screen.findByText(/was saved in this browser/);
    const savedId = savedMessage.textContent?.match(/report ([\w-]+)/)?.[1];
    expect(savedId).toBeTruthy();
    expect(screen.getByText("Report saved.")).toBeTruthy();

    const stored = JSON.parse(localStorage.getItem(COMPLAINTS_KEY) ?? "null");
    const saved = stored.complaints.find((complaint: { id: string }) => complaint.id === savedId);
    expect(saved).toMatchObject({
      language: "en",
      category: "garbage",
      location: { latitude: 12.9716, longitude: 77.5946, landmark: "Fictional Demo Street Bus Stop" },
    });
    expect(JSON.stringify(saved)).not.toMatch(/audio|rawTranscript/i);

    cleanup();
    const reloadedStore = createComplaintStore();
    expect(reloadedStore.getById(savedId!)).toEqual(saved);
  });

  it("shows the same sanitized address at review, in storage, and on complaint detail", async () => {
    const { unmount } = setup();
    await screen.findByRole("button", { name: "English" });
    fireEvent.click(screen.getByRole("button", { name: "Choose unmapped test point" }));
    fireEvent.change(screen.getByLabelText("Readable address or nearby landmark"), {
      target: { value: "  Cedar Park entrance, reference 12345  " },
    });
    const continueButton = screen.getByRole<HTMLButtonElement>("button", { name: "Continue with selected location" });
    await waitFor(() => expect(continueButton.disabled).toBe(false));
    fireEvent.click(continueButton);
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Garbage has piled up near the library." },
    });
    expect(screen.getByLabelText<HTMLInputElement>("Public landmark").value).toBe("library");

    fireEvent.click(screen.getByRole("button", { name: "Review report" }));
    const review = await screen.findByRole("region", { name: "Review your report" });
    const expected = "Cedar Park entrance, reference [redacted]";
    const reviewedLocation = within(review).getByText(expected).textContent;
    expect(review.textContent).not.toContain("12345");
    expect(screen.getByText(/Selected address:/).textContent).not.toContain("12345");
    expect(localStorage.getItem(COMPLAINTS_KEY)).toBeNull();
    fireEvent.click(within(review).getByRole("button", { name: "Yes, save report" }));

    const savedMessage = await screen.findByText(/was saved in this browser/);
    const savedId = savedMessage.textContent?.match(/report ([\w-]+)/)?.[1];
    if (!savedId) throw new Error("Expected a saved report ID");
    const saved = createComplaintStore().getById(savedId);
    expect(saved?.location).toEqual({
      latitude: 12.9716, longitude: 77.5946, landmark: reviewedLocation,
    });
    expect(localStorage.getItem(COMPLAINTS_KEY)).not.toContain("12345");

    unmount();
    render(<ComplaintDetail id={savedId} />);
    expect((await screen.findByText(expected)).textContent).toBe(reviewedLocation);
  });

  it("requires an explicit map point and saves a manual fallback address with its coordinates", async () => {
    setup();
    await screen.findByRole("button", { name: "English" });
    fireEvent.click(screen.getByRole("button", { name: "Choose unmapped test point" }));
    expect((await screen.findByRole("button", { name: "Continue with selected location" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Readable address or nearby landmark"), { target: { value: "Cedar Park entrance" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Continue with selected location" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Continue with selected location" }));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Garbage has piled up near Cedar Park." } });
    fireEvent.change(screen.getByLabelText("Public landmark"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Use selected location" }));
    expect((screen.getByLabelText("Public landmark") as HTMLInputElement).value).toBe("Cedar Park entrance");
    fireEvent.click(screen.getByRole("button", { name: "Review report" }));
    await screen.findByRole("heading", { name: "Review your report" });
    fireEvent.click(screen.getByRole("button", { name: "Yes, save report" }));

    const savedMessage = await screen.findByText(/was saved in this browser/);
    const savedId = savedMessage.textContent?.match(/report ([\w-]+)/)?.[1];
    const stored = JSON.parse(localStorage.getItem(COMPLAINTS_KEY) ?? "null");
    expect(stored.complaints.find((complaint: { id: string }) => complaint.id === savedId)).toMatchObject({
      location: { latitude: 12.9716, longitude: 77.5946, landmark: "Cedar Park entrance" },
    });
  });
});
