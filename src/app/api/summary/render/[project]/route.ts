import { statusHostedRender } from "@/providers/video/hosted-render";

export const maxDuration = 10;

export async function GET(_request: Request, context: { params: Promise<{ project: string }> }): Promise<Response> {
  const { project } = await context.params;
  return statusHostedRender(project);
}
