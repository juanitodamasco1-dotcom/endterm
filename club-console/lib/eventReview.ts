import type { ClubEvent, EventReview } from "@/types/club";

type EventDetails = Omit<ClubEvent, "id" | "review">;

function materialDetails(event: EventDetails) {
  return {
    name: event.name, category: event.category, description: event.description || "",
    date: event.date, startTime: event.startTime || "", endTime: event.endTime || "",
    venue: event.venue || "", targetParticipants: event.targetParticipants ?? null,
    status: event.status || "auto", photos: event.photos || [],
    collaborators: event.collaborators || [], externalPartners: event.externalPartners || [],
  };
}

/** A registrar approval applies to the reviewed details, not later edits. */
export function eventReviewAfterSave(previous: ClubEvent | undefined, details: EventDetails, submit: boolean, submittedAt = new Date().toISOString()): EventReview {
  const prior = previous?.review || { status: "draft" as const };
  if (submit) return { status: "pending", note: "", submittedAt, resubmitted: prior.status === "declined" || prior.status === "missing" };
  if (previous && (prior.status === "approved" || prior.status === "pending") &&
      JSON.stringify(materialDetails(previous)) !== JSON.stringify(materialDetails(details))) {
    return { status: "draft" };
  }
  return prior;
}
