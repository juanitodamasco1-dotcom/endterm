export async function GET() {
  const unavailable = () => Response.json(
    { code: "CATALOG_UNAVAILABLE", error: "Course catalog unavailable." }, { status: 503 }
  );
  try {
    const url = new URL("/api/public/catalog", process.env.JDJS_BASE_URL);
    if (url.protocol !== "https:") return unavailable();
    const response = await fetch(url, {
      credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    if (response.status !== 200) return unavailable();
    const { colleges, courses } = await response.json();
    if (!Array.isArray(colleges) || !colleges.every(name => typeof name === "string") ||
        !Array.isArray(courses) || !courses.every(course =>
          typeof course?.id === "string" && typeof course.name === "string" &&
          (course.college === null || typeof course.college === "string"))) return unavailable();
    return Response.json({ colleges, courses });
  } catch {
    return unavailable();
  }
}
