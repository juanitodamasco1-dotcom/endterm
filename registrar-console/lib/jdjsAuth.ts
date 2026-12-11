export interface JdjsClubAdmin {
  id: string;
  displayName: string;
  role: "admin";
  site: "clubs";
}

/**
 * Verifies a Supabase Auth access token against the JDJS Connected Site
 * Administrators endpoint for Club Event Facilitation (`site = 'clubs'`).
 */
export async function getClubAdmin(
  accessToken: string
): Promise<JdjsClubAdmin | null> {
  const baseUrl = process.env.JDJS_BASE_URL;
  if (!baseUrl) return null;

  try {
    const response = await fetch(
      new URL("/api/connected-sites/clubs/auth", baseUrl),
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      }
    );

    if (response.status !== 200) return null;
    const body = (await response.json()) as { admin?: Partial<JdjsClubAdmin> };
    const admin = body?.admin;
    return admin?.site === "clubs" &&
      admin.role === "admin" &&
      typeof admin.id === "string"
      ? (admin as JdjsClubAdmin)
      : null;
  } catch {
    return null;
  }
}
