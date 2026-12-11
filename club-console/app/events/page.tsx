import type { Metadata } from "next";
import { ExternalEventsPage } from "@/components/ExternalEventsPage";

export const metadata: Metadata = {
  title: "Campus Events & Announcements · JDJS University",
  description: "Public student organization events and official announcements",
};

export default function EventsBoardRoute() {
  return <ExternalEventsPage />;
}
