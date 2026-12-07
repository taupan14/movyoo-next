// app/api/upload/article-cover/route.ts — UPDATED
// POST multipart/form-data dengan field "file" → upload ke bucket "articles"
// Perubahan: super_admin diizinkan, whitelist mime, ekstensi diturunkan dari mime.

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase-server";

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!["contributor", "admin", "super_admin"].includes(profile?.role ?? "")) {
    return NextResponse.json({ error: "Bukan kontributor" }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;

  if (!file)
    return NextResponse.json(
      { error: "File tidak ditemukan" },
      { status: 400 },
    );

  const ext = ALLOWED_TYPES[file.type];
  if (!ext)
    return NextResponse.json(
      { error: "Format harus JPG, PNG, atau WebP" },
      { status: 400 },
    );
  if (file.size > 3 * 1024 * 1024)
    return NextResponse.json(
      { error: "Ukuran maksimal 3 MB" },
      { status: 400 },
    );

  const path = `${user.id}/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("articles")
    .upload(path, file, { upsert: false, contentType: file.type });

  if (uploadError)
    return NextResponse.json({ error: uploadError.message }, { status: 400 });

  const { data: urlData } = supabase.storage
    .from("articles")
    .getPublicUrl(path);

  return NextResponse.json({ cover_path: urlData.publicUrl });
}
