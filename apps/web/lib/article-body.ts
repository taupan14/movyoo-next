// lib/article-body.ts — FILE BARU
//
// Satu-satunya jalan mengubah isi artikel (Markdown dari kontributor, atau HTML
// lama dari generator AI) menjadi HTML AMAN untuk dirender.
//
// Pakai di SISI SERVER (mis. app/articles/[slug]/page.tsx) sebelum data
// dikirim ke komponen klien. Jangan impor dari komponen "use client", supaya
// sanitize-html tidak ikut ke bundle browser.
//
// Nanti dipindah ke packages/content agar pratinjau CMS identik dengan web publik.

import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

// HTML lama diawali tag blok. Markdown kontributor hampir tidak pernah begitu.
const BLOCK_HTML =
  /^\s*<(p|h[1-6]|ul|ol|li|div|blockquote|table|figure)[\s>]/im;

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "h2",
    "h3",
    "h4",
    "p",
    "br",
    "hr",
    "div",
    "span",
    "ul",
    "ol",
    "li",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "blockquote",
    "code",
    "pre",
    "a",
    "img",
    "figure",
    "figcaption",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https"] },
  allowProtocolRelative: false,
  transformTags: {
    // <h1> sudah dipakai judul halaman
    h1: "h2",
    a: sanitizeHtml.simpleTransform(
      "a",
      { rel: "noopener noreferrer nofollow", target: "_blank" },
      true,
    ),
  },
};

export function renderArticleBody(body: string | null | undefined): string {
  if (!body) return "";
  const html = BLOCK_HTML.test(body)
    ? body
    : (marked.parse(body, { async: false, gfm: true }) as string);
  return sanitizeHtml(html, OPTIONS);
}
