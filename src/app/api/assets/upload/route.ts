import path from "node:path";
import { NextResponse } from "next/server";
import { saveBufferAsset } from "@/lib/assets";
import { getCurrentUser } from "@/lib/auth";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "이미지 파일이 필요합니다." }, { status: 400 });
  }
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "이미지 크기는 15MB 이하만 지원합니다." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = path.extname(file.name).replace(/^\./, "").toLowerCase() || "png";
  const url = saveBufferAsset(buffer, ext);

  return NextResponse.json({ url });
}
