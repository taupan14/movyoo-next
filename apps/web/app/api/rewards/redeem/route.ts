import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase-server";

const KNOWN_ERRORS: Record<string, { status: number; message: string }> = {
  reward_unavailable: { status: 409, message: "Reward tidak tersedia" },
  out_of_stock: { status: 409, message: "Stok habis" },
  insufficient_points: { status: 402, message: "Poin tidak cukup" },
  no_progression: { status: 404, message: "Data progression tidak ditemukan" },
};

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Login terlebih dahulu" },
      { status: 401 },
    );
  }

  const { reward_id } = await req.json();
  if (!reward_id) {
    return NextResponse.json(
      { error: "reward_id diperlukan" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase.rpc("redeem_reward", {
    p_reward_id: reward_id,
  });

  if (error) {
    const known = KNOWN_ERRORS[error.message];
    if (known) {
      return NextResponse.json(
        { error: known.message },
        { status: known.status },
      );
    }
    console.error("[redeem]", error);
    return NextResponse.json(
      { error: "Gagal melakukan redeem" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    success: true,
    redemption_id: data.redemption_id,
    points_spent: data.points_spent,
    remaining_points: data.remaining_points,
    message: `Berhasil redeem "${data.reward_name}"!`,
  });
}
