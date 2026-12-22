export const runtime = "nodejs";

const problem = (code: string, message: string, status: number) =>
  Response.json({ detail: { code, message } }, { status });

export async function POST(request: Request) {
  const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return problem("bad_request", "The upload was incomplete. Try again.", 400);
  }

  try {
    const res = await fetch(`${backend}/analyze`, {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(30_000),
    });
    return Response.json(await res.json(), { status: res.status });
  } catch (error) {
    console.error("Backend request failed:", error);
    return problem(
      "backend_unavailable",
      "The analysis service is not responding. Check that the backend is running, then try again.",
      502,
    );
  }
}
