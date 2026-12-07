// app/api/contributor/articles/[id]/route.ts — UPDATED
// Alur: draft -> review -> published. Aturan utama dipaksa trigger DB;
// route ini memberi pesan yang ramah dan menolak lebih awal.
//   GET    → artikel milik sendiri + media (prefill form edit)
//   PATCH  → draft: edit/kirim review | review: hanya tarik kembali ke draft
//            | published: ditolak (perubahan oleh admin)
//   DELETE → hanya draft/review

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase-server";
import { moderateText, moderationMessage } from "@/lib/moderation";
import { notifyArticleSubmitted } from "@/lib/notify-review";
import type { ArticleFormInput, ArticleMediaLink } from "@/types/contributor";

function friendlyDbError(message: string) {
  if (message.includes("withdraw_first")) {
    return {
      status: 409,
      error: "Artikel sedang direview. Tarik kembali ke draft untuk mengedit.",
    };
  }
  if (message.includes("workflow_forbidden")) {
    return { status: 403, error: "Perubahan status tidak diizinkan." };
  }
  return null;
}

async function saveMediaLinks(
  supabase: Awaited<ReturnType<typeof createSupabaseServer>>,
  articleId: number,
  media: ArticleFormInput["media"],
) {
  if (!media) return;

  // Replace penuh: hapus semua link lama, insert ulang sesuai urutan baru
  await supabase.from("article_movies").delete().eq("article_id", articleId);
  await supabase.from("article_tv").delete().eq("article_id", articleId);

  const movieRows = media
    .filter((m) => m.media_type === "movie")
    .map((m) => ({
      article_id: articleId,
      movie_id: m.id,
      sort_order: m.sort_order,
      note: m.note?.trim() || null,
    }));

  const tvRows = media
    .filter((m) => m.media_type === "tv")
    .map((m) => ({
      article_id: articleId,
      tv_id: m.id,
      sort_order: m.sort_order,
      note: m.note?.trim() || null,
    }));

  if (movieRows.length) {
    await supabase.from("article_movies").insert(movieRows);
  }
  if (tvRows.length) {
    await supabase.from("article_tv").insert(tvRows);
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("articles")
    .select(
      `
      *,
      article_movies (
        movie_id, sort_order, note,
        movies ( id, title, poster_path, release_date )
      ),
      article_tv (
        tv_id, sort_order, note,
        tv_series ( id, name, poster_path, first_air_date )
      )
      `,
    )
    .eq("id", params.id)
    .eq("author_id", user.id)
    .maybeSingle();

  if (error)
    return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data)
    return NextResponse.json(
      { error: "Artikel tidak ditemukan" },
      { status: 404 },
    );

  const movieMedia: ArticleMediaLink[] = (data.article_movies ?? []).map(
    (am: any) => ({
      media_type: "movie" as const,
      id: am.movie_id,
      title: am.movies?.title ?? "",
      poster_path: am.movies?.poster_path ?? null,
      release_date: am.movies?.release_date ?? null,
      note: am.note ?? "",
      sort_order: am.sort_order,
    }),
  );

  const tvMedia: ArticleMediaLink[] = (data.article_tv ?? []).map(
    (at: any) => ({
      media_type: "tv" as const,
      id: at.tv_id,
      title: at.tv_series?.name ?? "",
      poster_path: at.tv_series?.poster_path ?? null,
      release_date: at.tv_series?.first_air_date ?? null,
      note: at.note ?? "",
      sort_order: at.sort_order,
    }),
  );

  const media = [...movieMedia, ...tvMedia].sort(
    (a, b) => a.sort_order - b.sort_order,
  );

  const { article_movies, article_tv, ...articleFields } = data as any;

  return NextResponse.json({ article: { ...articleFields, media } });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Pastikan artikel ini memang miliknya
  const { data: existing } = await supabase
    .from("articles")
    .select("id, status, title, title_en, excerpt, body, meta_title, meta_desc")
    .eq("id", params.id)
    .eq("author_id", user.id)
    .maybeSingle();

  if (!existing)
    return NextResponse.json(
      { error: "Artikel tidak ditemukan" },
      { status: 404 },
    );

  const body = (await req.json()) as Partial<ArticleFormInput>;

  // Masa transisi: klien lama mengirim "published" → dianggap "review".
  const rawStatus = body.status as string | undefined;
  const nextStatus: "draft" | "review" | undefined =
    rawStatus === "review" || rawStatus === "published"
      ? "review"
      : rawStatus === "draft"
        ? "draft"
        : undefined;

  if (existing.status === "published") {
    return NextResponse.json(
      { error: "Artikel sudah terbit. Perubahan dilakukan oleh tim Movyoo." },
      { status: 403 },
    );
  }

  // Sedang direview: satu-satunya aksi yang boleh adalah menarik kembali ke draft.
  if (existing.status === "review") {
    if (nextStatus !== "draft") {
      return NextResponse.json(
        {
          error:
            "Artikel sedang direview. Tarik kembali ke draft untuk mengedit.",
        },
        { status: 409 },
      );
    }
    const { data, error } = await supabase
      .from("articles")
      .update({ status: "draft" })
      .eq("id", params.id)
      .eq("author_id", user.id)
      .select("*")
      .single();
    if (error) {
      const friendly = friendlyDbError(error.message);
      return NextResponse.json(
        { error: friendly?.error ?? error.message },
        { status: friendly?.status ?? 400 },
      );
    }
    return NextResponse.json({ article: data });
  }

  // existing.status === "draft"
  if (nextStatus === "review") {
    // Moderasi atas isi efektif (nilai baru, atau nilai tersimpan jika tidak dikirim)
    const eff = (v: string | undefined, cur: string | null) =>
      v !== undefined ? v : (cur ?? undefined);
    const title = eff(body.title, existing.title);
    const text = eff(body.body, existing.body);

    if (!title?.trim() || !text?.trim()) {
      return NextResponse.json(
        { error: "Judul dan isi artikel wajib diisi" },
        { status: 400 },
      );
    }

    const modResult = moderateText(
      title,
      eff(body.title_en, existing.title_en),
      eff(body.excerpt, existing.excerpt),
      text,
      eff(body.meta_title, existing.meta_title),
      eff(body.meta_desc, existing.meta_desc),
    );
    if (!modResult.passed) {
      return NextResponse.json(
        { error: moderationMessage(modResult), flagged: modResult.flagged },
        { status: 422 },
      );
    }
  }

  const { data, error } = await supabase
    .from("articles")
    .update({
      ...(body.title !== undefined ? { title: body.title.trim() } : {}),
      ...(body.title_en !== undefined
        ? { title_en: body.title_en?.trim() || null }
        : {}),
      ...(body.excerpt !== undefined
        ? { excerpt: body.excerpt?.trim() || null }
        : {}),
      ...(body.body !== undefined ? { body: body.body } : {}),
      ...(body.cover_path !== undefined
        ? { cover_path: body.cover_path || null }
        : {}),
      ...(body.lang !== undefined ? { lang: body.lang } : {}),
      ...(body.meta_title !== undefined
        ? { meta_title: body.meta_title?.trim() || null }
        : {}),
      ...(body.meta_desc !== undefined
        ? { meta_desc: body.meta_desc?.trim() || null }
        : {}),
      ...(body.topic_type !== undefined
        ? { topic_type: body.topic_type || null }
        : {}),
      ...(body.topic_value !== undefined
        ? { topic_value: body.topic_value?.trim() || null }
        : {}),
      ...(nextStatus !== undefined ? { status: nextStatus } : {}),
    })
    .eq("id", params.id)
    .eq("author_id", user.id)
    .select("*")
    .single();

  if (error) {
    const friendly = friendlyDbError(error.message);
    return NextResponse.json(
      { error: friendly?.error ?? error.message },
      { status: friendly?.status ?? 400 },
    );
  }

  // Link film/series hanya boleh berubah saat draft (kita sudah di cabang draft)
  try {
    await saveMediaLinks(supabase, Number(params.id), body.media);
  } catch (linkError) {
    console.error(
      "[contributor/articles PATCH] gagal sync media link:",
      linkError,
    );
  }

  if (nextStatus === "review") {
    await notifyArticleSubmitted(
      { id: data.id, title: data.title, slug: data.slug },
      user.email,
    );
  }

  return NextResponse.json({ article: data });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: existing } = await supabase
    .from("articles")
    .select("id, status")
    .eq("id", params.id)
    .eq("author_id", user.id)
    .maybeSingle();

  if (!existing)
    return NextResponse.json(
      { error: "Artikel tidak ditemukan" },
      { status: 404 },
    );
  if (existing.status === "published") {
    return NextResponse.json(
      { error: "Artikel yang sudah terbit tidak bisa dihapus." },
      { status: 403 },
    );
  }

  // Bersihkan tautan film/series dulu (FK tanpa cascade)
  await supabase.from("article_movies").delete().eq("article_id", existing.id);
  await supabase.from("article_tv").delete().eq("article_id", existing.id);

  // .select("id") agar terdeteksi jika RLS menolak (0 baris terhapus tanpa error)
  const { data: deleted, error } = await supabase
    .from("articles")
    .delete()
    .eq("id", params.id)
    .eq("author_id", user.id)
    .select("id");

  if (error)
    return NextResponse.json({ error: error.message }, { status: 400 });
  if (!deleted?.length) {
    return NextResponse.json(
      { error: "Artikel tidak bisa dihapus." },
      { status: 403 },
    );
  }

  return NextResponse.json({ ok: true });
}
