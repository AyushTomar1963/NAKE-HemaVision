export const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const problem = (code: string, message: string, status: number) =>
  Response.json({ detail: { code, message } }, { status });

/** Pass an uploaded form on to the Python service and return its JSON reply. */
export async function forwardForm(request: Request, path: string) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return problem("bad_request", "The upload was incomplete. Try again.", 400);
  }
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    return Response.json(await res.json(), { status: res.status });
  } catch (error) {
    console.error(`Backend request to ${path} failed:`, error);
    return problem(
      "backend_unavailable",
      "The scan service isn’t responding. Your photo is fine. Wait a moment, then try again.",
      502,
    );
  }
}
