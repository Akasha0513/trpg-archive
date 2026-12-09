import fs from "node:fs";
import { NextResponse } from "next/server";
import { getMimeFromFilename, resolveSafeAssetPath } from "@/lib/assets";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const fullPath = resolveSafeAssetPath(filename);
  if (!fullPath) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const buffer = fs.readFileSync(fullPath);
  const contentType = getMimeFromFilename(filename);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
