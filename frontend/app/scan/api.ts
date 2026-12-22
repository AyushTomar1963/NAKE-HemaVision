export type ScreenResult = {
  hemoglobin_g_dL: number;
  interval_g_dL: [number, number];
  interval_coverage: number;
  assessment: "likely" | "uncertain" | "unlikely";
  population_label: string;
  cutoff_g_dL: number;
  frames_used: number;
  frames_received: number;
  frame_index: number;
  outline: [number, number][];
  warnings: string[];
};

export type CheckResult = { ready: boolean; code: string; hint: string };

async function post<T>(path: string, body: FormData): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", body });
  } catch {
    throw new Error("You seem to be offline. Check your connection, then try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(data?.detail?.message ?? "Something went wrong. Try again.");
  }
  return data;
}

export function screen(photos: Blob[], population: string) {
  const body = new FormData();
  photos.forEach((photo, i) => body.append("file", photo, `photo-${i}.jpg`));
  body.append("population", population);
  return post<ScreenResult>("/api/analyze", body);
}

export function check(photo: Blob) {
  const body = new FormData();
  body.append("file", photo, "view.jpg");
  return post<CheckResult>("/api/check", body);
}
