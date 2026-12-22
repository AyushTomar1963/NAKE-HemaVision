import { forwardForm } from "@/app/lib/backend";

export const POST = (request: Request) => forwardForm(request, "/analyze");
