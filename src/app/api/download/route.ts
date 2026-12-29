const MAX_FORM_BODY_BYTES = 16_384;

function errorResponse(message: string, status: number): Response {
  return Response.json(
    { error: message },
    {
      status,
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    },
  );
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (!Number.isFinite(contentLength) || contentLength > MAX_FORM_BODY_BYTES) {
    return errorResponse("The download request is too large.", 413);
  }

  if (
    request.headers.get("content-type")?.split(";")[0] !==
    "application/x-www-form-urlencoded"
  ) {
    return errorResponse("The download request is invalid.", 400);
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    return errorResponse("The download request is not authorized.", 403);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse("The download request is invalid.", 400);
  }
  if (Buffer.byteLength(rawBody, "utf8") > MAX_FORM_BODY_BYTES) {
    return errorResponse("The download request is too large.", 413);
  }

  const token = new URLSearchParams(rawBody).get("token");
  if (!token || token.length > MAX_FORM_BODY_BYTES) {
    return errorResponse("The download authorization is missing.", 400);
  }

  const renderApiUrl = process.env.RENDER_API_URL;
  if (!renderApiUrl) {
    return errorResponse("The download service is not configured yet.", 503);
  }

  let downloadUrl: URL;
  try {
    const backendUrl = new URL(renderApiUrl);
    if (
      backendUrl.protocol !== "https:" ||
      backendUrl.username ||
      backendUrl.password
    ) {
      throw new Error("Invalid backend URL.");
    }
    downloadUrl = new URL("/download", backendUrl);
  } catch {
    return errorResponse("The download service URL is invalid.", 503);
  }

  try {
    const upstream = await fetch(downloadUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin,
      },
      body: new URLSearchParams({ token }),
      redirect: "manual",
      signal: request.signal,
    });

    const headers = new Headers({
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    for (const headerName of ["content-type", "content-disposition"]) {
      const value = upstream.headers.get(headerName);
      if (value) headers.set(headerName, value);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    console.error(
      "Download proxy failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
    return errorResponse("The download service could not be reached.", 502);
  }
}
