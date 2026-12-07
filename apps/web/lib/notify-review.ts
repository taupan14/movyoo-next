const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Email ke tim saat artikel dikirim untuk review.
 * Wajib di-await di route (Vercel menghentikan fungsi setelah response).
 * Kegagalan email tidak boleh menggagalkan pengiriman artikel.
 */
export async function notifyArticleSubmitted(
  article: { id: number; title: string; slug: string },
  authorEmail?: string | null,
) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    console.warn("[notify-review] BREVO_API_KEY belum di-set");
    return;
  }

  const to = process.env.REVIEW_NOTIFY_EMAIL ?? "hello@movyoo.id";
  const cms = process.env.CMS_BASE_URL ?? "https://cms.movyoo.id";

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: "Movyoo",
          email: process.env.BREVO_SENDER_EMAIL ?? "no-reply@movyoo.id",
        },
        to: [{ email: to }],
        subject: `Artikel menunggu review: ${article.title}`,
        htmlContent: `<p>Artikel baru menunggu review:</p>
          <p><strong>${esc(article.title)}</strong>${
            authorEmail ? `<br/>Penulis: ${esc(authorEmail)}` : ""
          }</p>
          <p><a href="${cms}/articles/${article.id}">Buka di CMS</a></p>
          <p>Jika tidak direview, artikel terbit otomatis 6 jam setelah dikirim.</p>`,
      }),
    });
    if (!res.ok) {
      console.error("[notify-review] Brevo", res.status, await res.text());
    }
  } catch (err) {
    console.error("[notify-review]", err);
  }
}
