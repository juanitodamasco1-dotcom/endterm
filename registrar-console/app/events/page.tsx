import type { Metadata } from "next";
import { ExternalEventsPage } from "@/components/ExternalEventsPage";

export const metadata: Metadata = {
  title: "Campus Events & Announcements · JDJS University",
  description: "Official Registrar notices and approved student organization events",
};

export default function EventsBoardRoute() {
  return <ExternalEventsPage />;
}
