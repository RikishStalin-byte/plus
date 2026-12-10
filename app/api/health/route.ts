import { NextResponse } from "next/server";
import { checkAiStatus } from "@/lib/ai";
import { checkGitHubConnection } from "@/lib/github";

export const dynamic = "force-dynamic";

export async function GET() {
  const [github, ai] = await Promise.all([checkGitHubConnection(), checkAiStatus()]);

  return NextResponse.json(
    {
      ok: true,
      connection: { github, ai },
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
