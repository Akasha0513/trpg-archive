import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isDevLoginAllowed, isDiscordOAuthConfigured } from "@/lib/config";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({
    user,
    discordConfigured: isDiscordOAuthConfigured(),
    devLoginAllowed: isDevLoginAllowed(),
  });
}
