import { Announcement } from "@/types/club";

function escXml(s: string): string {
  return s
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function svgBanner(
  bg1: string,
  bg2: string,
  tag: string,
  headline: string,
  sub: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="440" viewBox="0 0 960 440">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="960" height="440" fill="url(#g)"/>
    <circle cx="830" cy="90" r="170" fill="rgba(255,255,255,0.08)"/>
    <circle cx="120" cy="390" r="190" fill="rgba(255,255,255,0.05)"/>
    <rect x="56" y="48" width="220" height="34" rx="17" fill="rgba(255,255,255,0.16)"/>
    <text x="166" y="70" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="13" font-weight="700" letter-spacing="1.2">${escXml(tag)}</text>
    <text x="56" y="214" fill="#FFFFFF" font-family="Georgia,serif" font-size="40" font-weight="700">${escXml(headline)}</text>
    <text x="56" y="262" fill="rgba(255,255,255,0.84)" font-family="system-ui,sans-serif" font-size="20">${escXml(sub)}</text>
    <line x1="56" y1="364" x2="904" y2="364" stroke="rgba(255,255,255,0.2)" stroke-width="1"/>
    <text x="56" y="398" fill="rgba(255,255,255,0.74)" font-family="system-ui,sans-serif" font-size="14" font-weight="600">JDJS UNIVERSITY · STUDENT AFFAIRS &amp; ORGANIZATIONS</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getDefaultAnnouncements(): Announcement[] {
  return [
    {
      id: "ANN-REG01",
      authorType: "admin",
      clubId: null,
      authorName: "Office of Student Affairs (OSA)",
      category: "Student Governance",
      title: "Year-End Activity Permit & Venue Booking Deadlines",
      body: "All accredited student organizations planning January and February campus events must submit event applications and venue permits at least 10 business days ahead. Updated safety and sound-system guidelines are available at Student Affairs Room 204.",
      date: "2026-12-05",
      startTime: "09:00",
      endTime: "17:00",
      venue: "Student Affairs Hall · Rm 204",
      pinned: true,
      photos: [
        svgBanner(
          "#1B2B44",
          "#2F527A",
          "OFFICIAL NOTICE",
          "Activity Permit Guidelines",
          "Spring Semester Venue & Safety Schedule · Office of Student Affairs"
        ),
      ],
      collaborators: [],
      createdAt: "2026-12-04T09:00:00.000Z",
    },
    {
      id: "ANN-CS01",
      authorType: "club",
      clubId: "CLB-CS101",
      authorName: "Computer Science Society",
      category: "Academic",
      title: "Open Registration: Winter Lightning Talks & Project Demo Night",
      body: "Bring a 5-minute demo of anything you built this semester—web apps, compilers, games, or hardware prototypes! Open to all programs; snacks and stickers provided.",
      date: "2026-12-08",
      startTime: "14:00",
      endTime: "17:00",
      venue: "CS Innovation Lounge · Bldg B",
      pinned: false,
      photos: [
        svgBanner(
          "#163A5F",
          "#1890FF",
          "CLUB ANNOUNCEMENT",
          "Winter Project Demo Night",
          "5-Minute Student Lightning Talks · Open to All Majors"
        ),
      ],
      collaborators: [],
      createdAt: "2026-12-04T14:30:00.000Z",
    },
    {
      id: "ANN-COLLAB01",
      authorType: "club",
      clubId: "CLB-CS101",
      authorName: "Computer Science Society",
      category: "Academic",
      title: "Joint Hardware + Firmware Build Session with Mechanical Engineers",
      body: "Co-hosted hands-on build afternoon pairing embedded software teams with CAD and mechatronics builders ahead of the Spring Robotics Showcase.",
      date: "2026-12-12",
      startTime: "13:00",
      endTime: "16:30",
      venue: "Engineering Makerspace · Lab 108",
      pinned: false,
      photos: [
        svgBanner(
          "#283048",
          "#5B6BA8",
          "JOINT WORKSHOP",
          "Mechatronics & Firmware Jam",
          "CS Society × Society of Mechanical Engineers"
        ),
      ],
      collaborators: [
        {
          clubId: "CLB-ME102",
          clubName: "Society of Mechanical Engineers",
        },
      ],
      createdAt: "2026-12-03T11:15:00.000Z",
    },
    {
      id: "ANN-THT01",
      authorType: "club",
      clubId: "CLB-THT104",
      authorName: "JDJS University Theatre Guild",
      category: "Arts & Culture",
      title: "Cast & Stage Crew Open Auditions — Winter Repertory",
      body: "Auditions for actors, lighting designers, stage managers, and set painters are open this Friday evening at the Little Theater. No prior stage experience required!",
      date: "2026-12-18",
      startTime: "18:00",
      endTime: "20:30",
      venue: "University Little Theater",
      pinned: false,
      photos: [
        svgBanner(
          "#4B1D3F",
          "#9E3B68",
          "ARTS & CULTURE",
          "Winter Repertory Auditions",
          "Actors, Stage Crew & Lighting · University Little Theater"
        ),
      ],
      collaborators: [],
      createdAt: "2026-12-02T16:00:00.000Z",
    },
  ];
}
